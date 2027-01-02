(function(root){
'use strict';

/*
 * Receipt extraction v2
 * Uses OCR geometry as evidence, not as ground truth. Scores rank candidates;
 * they are not calibrated probabilities. Ambiguous fields are deliberately left blank.
 */
const DATE_RE=/\b(20\d{2})[./-](\d{1,2})[./-](\d{1,2})\b|\b(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})\b/g;
const MONEY_RE=/(?<![\d])(?:\d{1,3}(?:[ .,'’\u00a0]\d{3})+|\d+)(?:[,.]\d{1,3})?(?![\d])/g;
const DATE_LABEL=/\b(date|datum|belegdatum|kaufdatum|rechnungsdatum|transaction date|receipt date|date of purchase|issued on|verkaufsdatum)\b/i;
const DATE_NEGATIVE=/\b(due date|fällig|faellig|expiry|expires|ablauf|gültig bis|gueltig bis|lieferdatum|delivery date|best before|mindestens haltbar)\b/i;
const TOTAL_LABEL=/\b(amount due|balance due|total due|grand total|total amount|total|summe|gesamt(?:betrag|summe)?|endbetrag|zahlbetrag|zu zahlen|rechnungsbetrag|zahlungsbetrag|amount payable|payable|to pay|payment total|invoice total|betrag)\b/i;
const TOTAL_NEGATIVE=/\b(subtotal|sub total|zwischen(?:summe)?|netto|mwst|ust|vat|tax|steuer|cash|bar gegeben|gegeben|change|rückgeld|rueckgeld|tip|trinkgeld|deposit|pfand|discount|rabatt|refund|gutschrift|anzahlung|card payment|visa|mastercard)\b/i;
const MERCHANT_NEGATIVE=/\b(invoice|rechnung|receipt|kassenbon|kassabon|beleg|bonnr|belegnr|uid|vat|mwst|ust|tel|telefon|phone|www\.|http|datum|date|summe|gesamt|total|betrag|zahlung|karte|cash|bar|change|rückgeld|rueckgeld|gegeben|steuer|tax|subtotal|zwischen|strasse|straße|str\.|gasse|platz|weg|filiale|kasse|kassierer|bediener|danke|thank you|welcome|willkommen|customer copy|merchant copy)\b/i;
const ITEM_NEGATIVE=/\b(subtotal|zwischen(?:summe)?|netto|mwst|ust|vat|tax|steuer|summe|gesamt|total|amount due|zahlbetrag|zu zahlen|rückgeld|rueckgeld|change|cash|bar gegeben|visa|mastercard|receipt|rechnung|beleg|datum|date|thank you|danke)\b/i;
const clean=s=>String(s==null?'':s).replace(/\s+/g,' ').trim();
const clamp=n=>Math.max(0,Math.min(.99,n));
const boxOf=o=>{const b=o&&o.bbox;if(!b)return null;const x0=Number(b.x0),y0=Number(b.y0),x1=Number(b.x1),y1=Number(b.y1);return [x0,y0,x1,y1].every(Number.isFinite)&&x1>=x0&&y1>=y0?{x0,y0,x1,y1,cx:(x0+x1)/2,cy:(y0+y1)/2,w:x1-x0,h:y1-y0}:null;};
const confidenceOf=o=>{const n=Number(o&&o.confidence);return Number.isFinite(n)?Math.max(0,Math.min(100,n)):0;};

function makeRows(data){
 const words=Array.isArray(data&&data.words)?data.words.map((w,i)=>({text:clean(w.text),box:boxOf(w),confidence:confidenceOf(w),index:i})).filter(w=>w.text&&w.box):[];
 if(words.length>=4){
  const heights=words.map(w=>Math.max(1,w.box.h)).sort((a,b)=>a-b),tol=Math.max(3,(heights[Math.floor(heights.length/2)]||10)*.72);
  const rows=[];
  words.sort((a,b)=>a.box.cy-b.box.cy||a.box.x0-b.box.x0).forEach(w=>{
   let row=rows.find(r=>Math.abs(r.cy-w.box.cy)<=tol);
   if(!row){row={words:[],cy:w.box.cy};rows.push(row)}
   row.words.push(w);row.cy=row.words.reduce((s,x)=>s+x.box.cy,0)/row.words.length;
  });
  return rows.map((r,i)=>{
   r.words.sort((a,b)=>a.box.x0-b.box.x0);
   const b={x0:Math.min(...r.words.map(w=>w.box.x0)),y0:Math.min(...r.words.map(w=>w.box.y0)),x1:Math.max(...r.words.map(w=>w.box.x1)),y1:Math.max(...r.words.map(w=>w.box.y1))};
   b.cx=(b.x0+b.x1)/2;b.cy=(b.y0+b.y1)/2;b.w=b.x1-b.x0;b.h=b.y1-b.y0;
   return {text:clean(r.words.map(w=>w.text).join(' ')),box:b,confidence:r.words.reduce((s,w)=>s+w.confidence,0)/r.words.length,index:i,source:'word-layout'};
  }).filter(r=>r.text);
 }
 const lines=Array.isArray(data&&data.lines)?data.lines:[];
 const out=lines.map((l,i)=>({text:clean(l.text),box:boxOf(l),confidence:confidenceOf(l),index:i,source:'ocr-line'})).filter(l=>l.text);
 if(out.length)return out;
 return String(data&&data.text||'').split(/\r?\n/).map((text,index)=>({text:clean(text),box:null,confidence:0,index,source:'plain-text'})).filter(x=>x.text);
}
function parseMoney(token){
 let s=String(token||'').replace(/[^\d.,'’ \u00a0]/g,'').replace(/[\u00a0'’ ]/g,'').trim();
 if(!s||!/\d/.test(s))return null;
 const comma=s.lastIndexOf(','),dot=s.lastIndexOf('.');
 if(comma>=0&&dot>=0){
  const decimal=comma>dot?',':'.',group=decimal===','?'.':',';
  s=s.split(group).join('').replace(decimal,'.');
 }else if(comma>=0||dot>=0){
  const sep=comma>=0?',':'.',parts=s.split(sep);
  if(parts.length>2){const tail=parts.pop();s=parts.join('')+'.'+tail}
  else{
   const tail=parts[1]||'';
   if(tail.length===3&&parts[0].length<=3){s=parts.join('')}
   else if(tail.length>=1&&tail.length<=3)s=parts[0]+'.'+tail;
   else return null;
  }
 }
 const n=Number(s);
 return Number.isFinite(n)&&n>0?n:null;
}
function moneyCandidates(line){
 const out=[];MONEY_RE.lastIndex=0;let m;
 while((m=MONEY_RE.exec(line.text))){
  const before=line.text.slice(Math.max(0,m.index-5),m.index),after=line.text.slice(m.index+m[0].length,m.index+m[0].length+5);
  const value=parseMoney(m[0]);if(value===null)continue;
  const hasCurrency=/€|eur|usd|gbp|chf|£|\$|₹|pln|czk|sek|nok|dkk|huf|cad|aud/i.test(line.text);
  const hasDecimal=/[,.]\d{1,3}$/.test(m[0]);
  if(!hasCurrency&&!hasDecimal)continue;
  // Avoid date fragments and bare long identifiers.
  if(/\d[./-]$/.test(before)||/^[./-]\d/.test(after))continue;
  out.push({value,token:m[0],index:m.index});
 }
 return out;
}
function parseDateToken(token,order){
 let m=token.match(/^(\d{4})[./-](\d{1,2})[./-](\d{1,2})$/),y,mo,d;
 if(m){y=+m[1];mo=+m[2];d=+m[3]}
 else{
  m=token.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})$/);if(!m)return '';
  const a=+m[1],b=+m[2];y=+m[3];if(y<100)y+=y<70?2000:1900;
  if(order==='MDY'){mo=a;d=b}else{d=a;mo=b}
  if(a<=12&&b<=12&&a!==b&&order==='AMBIGUOUS')return '';
 }
 const dt=new Date(Date.UTC(y,mo-1,d));
 return dt.getUTCFullYear()===y&&dt.getUTCMonth()===mo-1&&dt.getUTCDate()===d&&y>=1990&&y<=2100
  ?y+'-'+String(mo).padStart(2,'0')+'-'+String(d).padStart(2,'0'):'';
}
function extract(data,options){
 options=options||{};
 const rows=makeRows(data);
 if(!rows.length)return {date:emptyField(),amount:emptyField(),merchant:emptyField(),description:emptyField(),category:'Other',items:[],layoutAvailable:false,lineCount:0};
 const positioned=rows.filter(r=>r.box),minY=positioned.length?Math.min(...positioned.map(r=>r.box.y0)):0,maxY=positioned.length?Math.max(...positioned.map(r=>r.box.y1)):1,totalH=Math.max(1,maxY-minY);
 rows.forEach(r=>r.top=r.box?(r.box.y0-minY)/totalH:null);
 rows.sort((a,b)=>a.box&&b.box?a.box.cy-b.box.cy:a.index-b.index);
 const bottom=r=>r.top===null?0:r.top;
 const make=(value,confidence,evidence)=>({value,confidence:clamp(confidence),evidence,candidates:[]});

 // DATE: take a real calendar date. A date label is strongest; otherwise accept
 // a single explicit date in the receipt header/body, never a due/expiry date.
 const dateHits=[];
 rows.forEach(r=>{
  if(DATE_NEGATIVE.test(r.text))return;
  DATE_RE.lastIndex=0;let m;
  while((m=DATE_RE.exec(r.text))){
   const value=parseDateToken(m[0],options.dateOrder||'DMY');
   if(!value)continue;
   const labelled=DATE_LABEL.test(r.text);
   const header=r.top===null||r.top<.72;
   if(labelled||header)dateHits.push({value,score:labelled?.98:.84,evidence:r.text,index:r.index});
  }
 });
 const dateValues=[...new Set(dateHits.map(x=>x.value))];
 const dateHit=dateHits.sort((a,b)=>b.score-a.score)[0];
 const date=dateHit&&(dateHit.score>=.95||dateValues.length===1)?make(dateHit.value,dateHit.score,dateHit.evidence):emptyField();

 // AMOUNT: identify currency-bearing amounts (currency may be on the same OCR
 // row or an adjacent token row). Prefer an explicit payable-total label. If no
 // total label exists, use the lowest valid currency amount on the receipt.
 const amountHits=[];
 rows.forEach((r,i)=>{
  if(TOTAL_NEGATIVE.test(r.text))return;
  const nums=moneyCandidates(r);
  const adjacentCurrency=[r,rows[i-1],rows[i+1]].filter(Boolean).some(x=>/€|eur|usd|gbp|chf|£|\$|₹|pln|czk|sek|nok|dkk|huf|cad|aud/i.test(x.text));
  const hasCurrency=/€|eur|usd|gbp|chf|£|\$|₹|pln|czk|sek|nok|dkk|huf|cad|aud/i.test(r.text)||adjacentCurrency;
  if(!hasCurrency)return;
  const labelled=TOTAL_LABEL.test(r.text);
  const nearbyLabel=rows.some((x,j)=>x!==r&&TOTAL_LABEL.test(x.text)&&!TOTAL_NEGATIVE.test(x.text)&&Math.abs(j-i)<=2);
  nums.forEach(n=>amountHits.push({value:n.value,score:labelled?1:nearbyLabel?.96:.86,evidence:r.text,index:r.index,position:i,labelled:labelled||nearbyLabel}));
 });
 // When OCR puts currency in a separate row, join it to the preceding numeric row.
 rows.forEach((r,i)=>{
  if(!/€|eur|usd|gbp|chf|£|\$|₹|pln|czk|sek|nok|dkk|huf|cad|aud/i.test(r.text)||moneyCandidates(r).length)return;
  const prev=rows[i-1];if(!prev||TOTAL_NEGATIVE.test(prev.text))return;
  const nums=moneyCandidates(prev);if(!nums.length)return;
  const labelled=TOTAL_LABEL.test(prev.text)||rows.some((x,j)=>TOTAL_LABEL.test(x.text)&&Math.abs(j-(i-1))<=2);
  nums.forEach(n=>amountHits.push({value:n.value,score:labelled?.96:.86,evidence:prev.text+' '+r.text,index:prev.index,position:i-1,labelled}));
 });
 let amount=emptyField();
 if(amountHits.length){
  // A total label wins. Otherwise the last eligible currency amount wins.
  const labelled=amountHits.filter(x=>x.labelled);
  const pool=labelled.length?labelled:amountHits;
  pool.sort((a,b)=>b.position-a.position);
  const chosen=pool[0];
  // If two different payable-total labels compete, avoid inventing certainty.
  const distinct=new Set(labelled.map(x=>x.value));
  if(!labelled.length||distinct.size===1)amount=make(chosen.value,chosen.score,chosen.evidence);
 }

 // MERCHANT: first plausible business-name line at the top. Do not rank arbitrary
 // later text above it; skip obvious address, receipt and terminal metadata.
 const merchantRows=rows.filter(r=>{
  if(r.text.length<2||r.text.length>70||!/\p{L}{2}/u.test(r.text))return false;
  if(MERCHANT_NEGATIVE.test(r.text)||/@|https?:|www\./i.test(r.text))return false;
  if(/\b\d{4,}\b/.test(r.text)&&!/^\s*\d{1,2}[- ]?[A-Z]/i.test(r.text))return false;
  if(r.top!==null&&r.top>.35)return false;
  return true;
 });
 const merchantRow=merchantRows[0];
 const merchant=merchantRow?make(merchantRow.text,.92,merchantRow.text):emptyField();

 // DESCRIPTION: item names are the text portions of priced rows. Preserve the
 // printed wording and order; filter tax, total, payment and receipt metadata.
 const items=[];
 const receiptHasCurrency=rows.some(x=>/€|eur|usd|gbp|chf|£|\\$|₹|pln|czk|sek|nok|dkk|huf|cad|aud/i.test(x.text));
 rows.forEach(r=>{
  DATE_RE.lastIndex=0;
  if(r.text.length<3||r.text.length>120||ITEM_NEGATIVE.test(r.text)||DATE_RE.test(r.text))return;
  const nums=moneyCandidates(r);
  const hasCurrency=/€|eur|usd|gbp|chf|£|\$|₹|pln|czk|sek|nok|dkk|huf|cad|aud/i.test(r.text);
  // Item rows often omit the currency symbol; the receipt-level currency on the payable total is sufficient context.
  if(!nums.length||(!hasCurrency&&!receiptHasCurrency))return;
  let name=r.text.replace(MONEY_RE,' ').replace(/(?:€|eur|usd|gbp|chf|£|\$)\s*/ig,' ').replace(/^\s*\d+\s*(?:x|×)\s*/i,' ').replace(/\s+/g,' ').trim().replace(/[\s\-:]+$/,'');
  if(name.length<2||!/\p{L}{2}/u.test(name))return;
  if(!items.some(x=>x.toLocaleLowerCase()===name.toLocaleLowerCase()))items.push(name);
 });
 const description=items.length?make(items.join(', '),.88,items.join(' | ')):emptyField();
 const textForCategory=[merchant.value,...items].join(' ').toLowerCase();
 const categories=[
  ['Transport',/\b(fuel|diesel|petrol|gasoline|benzin|kraftstoff|parking|parkgebühr|garage|taxi|uber|bus|train|bahn|ticket|vignette|maut)\b/],
  ['Travel',/\b(hotel|hostel|booking|accommodation|unterkunft|flight|airline|airport|reise|travel|zimmer|nächtigung)\b/],
  ['Restaurants',/\b(restaurant|cafe|café|coffee|kaffee|pizza|burger|menu|menü|gaststätte|imbiss|bar)\b/],
  ['Utilities',/\b(strom|electricity|electric|gas bill|water bill|wasser|internet|telekom|heizung)\b/],
  ['Housing',/\b(miete|rent|mortgage|wohnung|hausverwaltung|property)\b/],
  ['Groceries',/\b(supermarkt|lebensmittel|grocery|groceries|billa|spar|hofer|lidl|aldi|rewe|milk|bread|brot|obst|gemüse|fleisch|cheese|käse)\b/]
 ];
 return {date,amount,merchant,description,category:(categories.find(c=>c[1].test(textForCategory))||['Other'])[0],items,layoutAvailable:positioned.length>=3,lineCount:rows.length};
}
function emptyField(){return {value:'',confidence:0,evidence:'',candidates:[]}}
function dedupe(items){
 const seen=new Set(),out=[];
 items.sort((a,b)=>b.confidence-a.confidence).forEach(x=>{const k=String(x.value).toLocaleLowerCase();if(!seen.has(k)){seen.add(k);out.push(x)}});
 return out;
}
const api={extract,parseMoney,parseDateToken};
if(typeof module!=='undefined'&&module.exports)module.exports=api;
root.ReceiptScanner=api;
})(typeof window!=='undefined'?window:globalThis);
