(function(root){
'use strict';

/*
 * Receipt extraction v3: English and German, any currency.
 * Fields that are doubtful are still filled when there is a sensible best guess,
 * but carry review:true so the UI can highlight them. Nothing is invented: with
 * no evidence a field stays empty.
 */
const VERSION='4.1';
const clean=s=>String(s==null?'':s).replace(/\s+/g,' ').trim();
const clamp=n=>Math.max(0,Math.min(.99,n));

/* ---------- rows ---------- */
const boxOf=o=>{const b=o&&o.bbox;if(!b)return null;const x0=Number(b.x0),y0=Number(b.y0),x1=Number(b.x1),y1=Number(b.y1);return [x0,y0,x1,y1].every(Number.isFinite)&&x1>=x0&&y1>=y0?{x0,y0,x1,y1,cy:(y0+y1)/2,h:y1-y0}:null;};
function makeRows(data){
 const words=(Array.isArray(data&&data.words)?data.words:[]).map(w=>({text:clean(w.text),box:boxOf(w)})).filter(w=>w.text&&w.box);
 if(words.length>=4){
  const heights=words.map(w=>Math.max(1,w.box.h)).sort((a,b)=>a-b),tol=Math.max(3,heights[Math.floor(heights.length/2)]*.6);
  const rows=[];
  words.sort((a,b)=>a.box.cy-b.box.cy||a.box.x0-b.box.x0).forEach(w=>{
   let row=rows.find(r=>Math.abs(r.cy-w.box.cy)<=tol);
   if(!row){row={words:[],cy:w.box.cy};rows.push(row)}
   row.words.push(w);row.cy=row.words.reduce((s,x)=>s+x.box.cy,0)/row.words.length;
  });
  return rows.sort((a,b)=>a.cy-b.cy).map(r=>({text:clean(r.words.sort((a,b)=>a.box.x0-b.box.x0).map(w=>w.text).join(' ')),y:r.cy,h:Math.max(...r.words.map(w=>w.box.h))}));
 }
 const lines=(Array.isArray(data&&data.lines)?data.lines:[]).map((l,i)=>{const b=boxOf(l);return {text:clean(l.text),y:b?b.cy:i,h:b?b.h:0}}).filter(l=>l.text);
 if(lines.length)return lines.sort((a,b)=>a.y-b.y);
 return String(data&&data.text||'').split(/\r?\n/).map(clean).filter(Boolean).map((text,i)=>({text,y:i}));
}

/* ---------- money ---------- */
function parseMoney(token){
 let s=String(token||'').replace(/[^\d.,'’ \u00a0]/g,'').replace(/[\u00a0'’ ]/g,'').trim();
 if(!s||!/\d/.test(s))return null;
 const comma=s.lastIndexOf(','),dot=s.lastIndexOf('.');
 if(comma>=0&&dot>=0){
  const decimal=comma>dot?',':'.',group=decimal===','?'.':',';
  s=s.split(group).join('').replace(decimal,'.');
 }else if(comma>=0||dot>=0){
  const sep=comma>=0?',':'.',parts=s.split(sep);
  if(parts.length>2){const tail=parts.pop();s=parts.join('')+(tail.length===3?'':'.')+tail}
  else{
   const tail=parts[1]||'';
   if(tail.length===3&&parts[0]!=='0'&&parts[0].length<=3)s=parts.join('');
   else if(tail.length>=1&&tail.length<=3)s=parts[0]+'.'+tail;
   else return null;
  }
 }
 const n=Number(s);
 return Number.isFinite(n)&&n>0?n:null;
}
const SYMBOLS=[['US\\$','USD'],['C\\$','CAD'],['A\\$','AUD'],['NZ\\$','NZD'],['HK\\$','HKD'],['S\\$','SGD'],['R\\$','BRL'],['€','EUR'],['£','GBP'],['₹','INR'],['₺','TRY'],['₩','KRW'],['₽','RUB'],['₴','UAH'],['₪','ILS'],['₫','VND'],['₱','PHP'],['฿','THB'],['₦','NGN'],['zł','PLN'],['Kč','CZK']];
const ISO=new Set(typeof Intl.supportedValuesOf==='function'?Intl.supportedValuesOf('currency'):[]);
'EUR USD GBP CHF INR PLN CZK HUF SEK NOK DKK CAD AUD NZD JPY CNY HKD SGD AED SAR ZAR BRL MXN TRY RON BGN LKR PKR BDT NPR THB MYR IDR KRW VND PHP'.split(' ').forEach(c=>ISO.add(c));
/* Codes that may appear anywhere. All others must touch a number, because codes such as ALL or TOP are ordinary words. */
const COMMON=new Set('EUR USD GBP CHF INR PLN CZK HUF SEK NOK DKK CAD AUD NZD JPY CNY HKD SGD AED SAR ZAR BRL MXN RON BGN LKR PKR BDT THB MYR IDR KRW'.split(' '));
const AMBIGUOUS=[[/\$/,['USD','CAD','AUD','NZD','SGD','HKD','MXN']],[/¥/,['JPY','CNY']],[/(^|[\d\s])kr\b/i,['SEK','NOK','DKK','ISK']],[/\bRs\.?(?=\s?\d)/i,['INR','LKR','PKR','NPR']],[/(\d\s?Ft\b)/,['HUF']],[/\bFr\.(?=\s?\d)/,['CHF']]];
function currenciesIn(text){
 const found=[];let rest=text;
 SYMBOLS.forEach(([sym,code])=>{const re=new RegExp(sym,'g');if(re.test(rest)){found.push(code);rest=rest.replace(re,' ')}});
 let m;const iso=/(?<![A-Za-z])[A-Z]{3}(?![A-Za-z])/g;
 while((m=iso.exec(rest))){
  const code=m[0];if(!ISO.has(code))continue;
  const touching=/\d[.,]?\d*\s*$/.test(rest.slice(0,m.index))||/^\s*\d/.test(rest.slice(m.index+3));
  if(COMMON.has(code)||(touching&&/\d[.,]\d{2}/.test(rest)))found.push(code);
 }
 return found;
}
function detectCurrency(rows,totalIndex,preferred){
 const score={};
 rows.forEach((r,i)=>currenciesIn(r.text).forEach(c=>score[c]=(score[c]||0)+(Math.abs(i-totalIndex)<=1&&totalIndex>=0?5:1)));
 const ranked=Object.keys(score).sort((a,b)=>score[b]-score[a]);
 if(ranked.length)return field(ranked[0],ranked.length===1?.97:.8,'printed on receipt',ranked.length>1,ranked.slice(1).map(c=>candidate(c,.5,'also printed')));
 const text=rows.map(r=>r.text).join('\n');
 for(const [re,codes] of AMBIGUOUS){
  if(!re.test(text))continue;
  const pick=codes.includes(preferred)?preferred:codes[0];
  return field(pick,codes.length===1?.9:.5,'symbol on receipt',codes.length>1,codes.filter(c=>c!==pick).map(c=>candidate(c,.3,'same symbol')));
 }
 return emptyField();
}

/* Repair common OCR damage inside prices only: "1O,5O" and "6, 46". */
function repair(text){
 return text.replace(/(\d[\dOo]?|[Il|]\d?)\s?([.,])\s([\dOo]{2})(?![\p{L}\d])/gu,'$1$2$3')
  .replace(/(?<![\p{L}])(?=[\dOoIl|]*\d)[\dOoIl|]+[.,][\dOo]{2}(?![\p{L}\d])/gu,t=>t.replace(/[Oo]/g,'0').replace(/[Il|]/g,'1'));
}
const MONEY_RE=/(?<![\d.,])(?:\d{1,3}(?:[.,'’]\d{3})+(?:[.,]\d{1,3})?|\d{1,3}(?:[ \u00a0]\d{3})+(?:[.,]\d{2}|(?=\s?(?:Ft|kr|Kč)\b))|\d+(?:[.,]\d{1,3})?)(?![\d]|[.,]\d)/g;
const HOURS=/(öffnungszeiten|oeffnungszeiten|opening (hours|times)|geöffnet|\bopen\b.*\d|\b(mo|di|mi|do|fr|sa|so|mon|tue|wed|thu|fri|sat|sun)\b\.?\s?(-|–|bis|to)\s?(mo|di|mi|do|fr|sa|so|mon|tue|wed|thu|fri|sat|sun)\b|\d{1,2}([:.]\d{2})?\s?(-|–|bis|to)\s?\d{1,2}([:.]\d{2})?\s?(uhr|h\b|am\b|pm\b))/i;
const RATE=/\b(fx|exchange rate|wechselkurs|umrechnungskurs|kurs|rate:)|\b1\s?[A-Z]{3}\s?=/i;
function amountsIn(text){
 if(HOURS.test(text)||RATE.test(text))return [];
 const s=repair(text).replace(DATE_NUMERIC,' ').replace(/\b\d{1,2}:\d{2}(:\d{2})?\b/g,' ');
 const hasCurrency=currenciesIn(s).length>0||AMBIGUOUS.some(a=>a[0].test(s));
 const out=[];let m;MONEY_RE.lastIndex=0;
 while((m=MONEY_RE.exec(s))){
  const before=s.slice(0,m.index),after=s.slice(m.index+m[0].length);
  if(/^\s?(%|kg\b|g\b|ml\b|l\b|[x×]\s?\d)/i.test(after)||/[x×@]\s?$/i.test(before))continue;
  const decimals=/[.,]\d{2}$/.test(m[0])||/[.,]\d{3}[.,]\d{1,3}$/.test(m[0]);
  const touching=/(€|£|\$|¥|₹|\b[A-Z]{3}|Ft|kr|Rs\.?)\s?$/.test(before)||/^\s?(€|£|\$|¥|₹|[A-Z]{3}\b|Ft\b|kr\b|,-)/.test(after);
  if(!decimals&&!(hasCurrency&&touching))continue;
  const value=parseMoney(m[0]);
  if(value!==null)out.push({value,decimals,words:/\p{L}{4,}/u.test(after),index:m.index,negative:/-\s?$/.test(before)||/^\s?-/.test(after)});
 }
 return out;
}

/* ---------- dates ---------- */
const DATE_NUMERIC=/(?<!\d)(?:20\d{2}\s?[./-]\s?\d{1,2}\s?[./-]\s?\d{1,2}|\d{1,2}\s?[./-]\s?\d{1,2}\s?[./-]\s?(?:20\d{2}|\d{2}))(?!\d|[.,]\d)/g;
const MONTHS={jan:1,jän:1,feb:2,mar:3,mär:3,maer:3,apr:4,may:5,mai:5,jun:6,jul:7,aug:8,sep:9,oct:10,okt:10,nov:11,dec:12,dez:12};
const MONTH_WORD='(jan(?:uary?|uar|\\.)?|jän(?:ner|\\.)?|feb(?:ruary?|ruar|er|\\.)?|mar(?:ch|\\.)?|mär(?:z|\\.)?|maerz|apr(?:il|\\.)?|may|mai|jun(?:e|i|\\.)?|jul(?:y|i|\\.)?|aug(?:ust|\\.)?|sep(?:t(?:ember)?|\\.)?|o[ck]t(?:ober|\\.)?|nov(?:ember|\\.)?|de[cz](?:ember|\\.)?)';
const DAY_MONTH=new RegExp('(?<!\\d)(\\d{1,2})(?:st|nd|rd|th)?[.\\s-]{0,2}'+MONTH_WORD+'[\\s,.\'-]{0,3}(20\\d{2}|\\d{2})(?!\\d)','gi');
const MONTH_DAY=new RegExp('(?<!\\p{L})'+MONTH_WORD+'\\s?(\\d{1,2})(?:st|nd|rd|th)?[,\\s]{1,3}(20\\d{2})(?!\\d)','giu');
const DATE_LABEL=/\b(date|datum|belegdatum|kaufdatum|rechnungsdatum)\b/i;
const DATE_NEGATIVE=/\b(due date|fällig|faellig|expiry|expires|ablauf|gültig|gueltig|valid until|lieferdatum|delivery date|best before|haltbar|return by)/i;
function iso(y,mo,d){
 if(y<100)y+=2000;
 const dt=new Date(Date.UTC(y,mo-1,d));
 return dt.getUTCFullYear()===y&&dt.getUTCMonth()===mo-1&&dt.getUTCDate()===d&&y>=1990&&y<=2100?y+'-'+String(mo).padStart(2,'0')+'-'+String(d).padStart(2,'0'):'';
}
function parseDateToken(token,order){
 const p=String(token).replace(/\s/g,'').split(/[./-]/).map(Number);
 if(p.length!==3)return '';
 if(p[0]>999)return iso(p[0],p[1],p[2]);
 const [a,b,y]=p;
 if(a<=12&&b<=12&&a!==b&&order==='AMBIGUOUS')return '';
 if(b>12&&a<=12)return iso(y,a,b);
 return order==='MDY'&&a<=12?iso(y,a,b):iso(y,b,a);
}
function detectDate(rows,order){
 const hits=[];
 rows.forEach(r=>{
  if(DATE_NEGATIVE.test(r.text))return;
  const score=DATE_LABEL.test(r.text)?.97:.85;
  const add=(value,doubt,alt)=>{if(value)hits.push({value,score:doubt?Math.min(score,.6):score,doubt,alt,evidence:r.text})};
  (r.text.match(DATE_NUMERIC)||[]).forEach(t=>{
   const p=t.replace(/\s/g,'').split(/[./-]/).map(Number);
   const doubt=t.includes('/')&&p[0]<=12&&p[1]<=12&&p[0]!==p[1];
   add(parseDateToken(t,order),doubt,doubt?parseDateToken(t,order==='MDY'?'DMY':'MDY'):'');
  });
  let m;const month=w=>MONTHS[w.toLowerCase().slice(0,w.toLowerCase().startsWith('maer')?4:3)];
  DAY_MONTH.lastIndex=0;while((m=DAY_MONTH.exec(r.text)))add(iso(+m[3],month(m[2]),+m[1]));
  MONTH_DAY.lastIndex=0;while((m=MONTH_DAY.exec(r.text)))add(iso(+m[3],month(m[1]),+m[2]));
 });
 if(!hits.length)return emptyField();
 hits.sort((a,b)=>b.score-a.score);
 const best=hits[0],others=[...new Set(hits.map(h=>h.value).concat(best.alt||[]).filter(v=>v&&v!==best.value))];
 return field(best.value,best.score,best.evidence,!!best.doubt||(others.length>0&&best.score<.95),others.map(v=>candidate(v,.4,best.evidence)));
}

/* ---------- total ---------- */
const STRONG=/\b(grand total|total due|total amount|amount due|balance due|amount payable|to pay|invoice total|zu zahlen|zahlbetrag|gesamtbetrag|gesamtsumme|endbetrag|endsumme|rechnungsbetrag|zahlungsbetrag)\b/i;
const NORMAL=/\b(total|summe|gesamt|betrag|amount|payable)\b/i;
const PAID=/\b(card|karte|kartenzahlung|visa|mastercard|maestro|bankomat|debit|paid|bezahlt|contactless)\b/i;
const NOT_TOTAL=/\b(sub\s?-?total|zwischensumme|zwischen|netto|net amount|change|rückgeld|rueckgeld|retour|gegeben|tendered|discount|rabatt|savings|ersparnis|gespart|tip|trinkgeld|deposit|pfand|refund|gutschrift|anzahlung|points|punkte|total items|anzahl)\b/i;
const TAX=/\b(mwst|ust|vat|gst|hst|tax|steuer|mehrwertsteuer|umsatzsteuer)\b/i;
const INCLUSIVE=/\b(incl|including|inkl|inklusive|with)\b/i;
const CASH=/^\W*(bar|cash|gegeben|tendered|bar gegeben|cash tendered)\b/i;
const CHANGE=/\b(change|rückgeld|rueckgeld|retour)\b/i;
function distance1(a,b){
 if(Math.abs(a.length-b.length)>1)return false;
 let i=0;while(i<a.length&&a[i]===b[i])i++;
 return a.slice(i+1)===b.slice(i+1)||a.slice(i)===b.slice(i+1)||a.slice(i+1)===b.slice(i);
}
/* Label text with OCR damage undone: "T0TAL" and "SUMNE" still count. */
function labelText(text){
 return text.replace(/\p{L}[\p{L}015|]{3,}/gu,w=>{
  const s=w.toLowerCase().replace(/0/g,'o').replace(/[1|]/g,'l').replace(/5/g,'s');
  return ['total','summe','gesamt','betrag'].find(k=>s===k||(s.length>=5&&s!=='subtotal'&&distance1(s,k)))||s;
 });
}
function tierOf(text){
 const t=labelText(text);
 if(NOT_TOTAL.test(t))return -1;
 if(TAX.test(t)&&!((STRONG.test(t)||NORMAL.test(t))&&INCLUSIVE.test(t)))return -1;
 if(STRONG.test(t))return 3;
 if(NORMAL.test(t))return 2;
 if(PAID.test(t))return 1;
 return 0;
}
const onlyAmount=t=>!/\p{L}{2,}/u.test(repair(t).replace(/(?<![A-Za-z])[A-Z]{3}(?![A-Za-z])|Ft|kr|zł|Kč/g,''));
function detectTotal(rows,hasCurrency){
 const printsDecimals=rows.some(r=>amountsIn(r.text).some(n=>n.decimals));
 const info=rows.map(r=>({text:r.text,tier:tierOf(r.text),nums:amountsIn(r.text).filter(n=>!n.negative&&(n.decimals||!printsDecimals||!n.words))}));
 const hits=[];
 info.forEach((r,i)=>{
  if(r.tier<1)return;
  if(r.nums.length){hits.push({value:r.nums[r.nums.length-1].value,tier:r.tier,index:i,evidence:r.text});return}
  /* A label on its own line takes the value from an amount-only neighbour. */
  for(const j of [i+1,i+2,i-1]){
   const n=info[j];
   if(n&&n.nums.length&&onlyAmount(n.text)&&n.tier>=0){hits.push({value:n.nums[n.nums.length-1].value,tier:r.tier,index:i,evidence:r.text+' '+n.text});break}
  }
 });
 const cash=info.find(r=>CASH.test(r.text)&&r.nums.length),change=info.find(r=>CHANGE.test(r.text)&&r.nums.length);
 const paidBack=cash&&change?Math.round((cash.nums[cash.nums.length-1].value-change.nums[change.nums.length-1].value)*100)/100:0;
 if(hits.length){
  hits.sort((a,b)=>b.tier-a.tier||b.index-a.index);
  const top=hits.filter(h=>h.tier===hits[0].tier),values=[...new Set(top.map(h=>h.value))];
  const confirmed=top.find(h=>h.value===paidBack||hits.some(o=>o.tier===1&&o.value===h.value&&o!==h));
  const best=confirmed||top[0];
  const doubt=!confirmed&&(values.length>1||best.tier===1);
  const score=confirmed?.98:doubt?.65:best.tier===3?.96:.92;
  const alternatives=[...new Set(hits.map(h=>h.value))].filter(v=>v!==best.value).map(v=>candidate(v,.4,hits.find(h=>h.value===v).evidence));
  return {field:field(best.value,score,best.evidence,doubt,alternatives),index:best.index};
 }
 if(paidBack>0)return {field:field(paidBack,.7,'cash minus change',true),index:info.indexOf(cash)};
 if(hasCurrency){
  const all=[];info.forEach((r,i)=>{if(r.tier===0&&!CASH.test(r.text))r.nums.forEach(n=>all.push({value:n.value,index:i,evidence:r.text}))});
  if(all.length){
   all.sort((a,b)=>b.value-a.value);
   return {field:field(all[0].value,.5,all[0].evidence,true,all.slice(1,4).map(h=>candidate(h.value,.3,h.evidence))),index:all[0].index};
  }
 }
 return {field:emptyField(),index:-1};
}

/* ---------- two-currency card payments ---------- */
const MARK='(?:\\[\\s?[xX✓✔]\\s?\\]|\\([xX✓✔]\\)|[☒☑✓✔])';
/* Terminals offering "pay in your own currency" print the amount twice and tick the one charged. */
function detectConversion(rows,preferred){
 const text=rows.map(r=>r.text).join('\n');
 const offered=/\b(fx rate|exchange rate|currency conversion|conversion rate|wechselkurs|umrechnungskurs|dcc)\b|\b1\s?[A-Z]{3}\s?=/i.test(text)||new RegExp(MARK).test(text);
 if(!offered)return null;
 const pairs={};
 rows.forEach((r,index)=>{
  if(RATE.test(r.text))return;
  const re=/(?<![A-Za-z])([A-Z]{3})\s?(\d[\d.,' ]*[.,]\d{2})(?!\d)|(?<![\d.,])(\d[\d.,']*[.,]\d{2})\s?([A-Z]{3})(?![A-Za-z])/g;let m;
  while((m=re.exec(r.text))){
   const code=m[1]||m[4],value=parseMoney(m[2]||m[3]);
   if(ISO.has(code)&&value!==null&&!pairs[code])pairs[code]={value,index,evidence:r.text};
  }
 });
 const codes=Object.keys(pairs);
 if(codes.length!==2)return null;
 const ticked=codes.filter(c=>new RegExp('(?<![A-Za-z])'+c+'(?![A-Za-z])(?:\\s?(?:AMOUNT|BETRAG))?\\s?'+MARK,'i').test(text));
 const code=ticked.length===1?ticked[0]:codes.includes(preferred)?preferred:codes[0],other=codes.find(c=>c!==code),doubt=ticked.length!==1;
 return {
  index:Math.min(pairs[code].index,pairs[other].index),
  amount:field(pairs[code].value,doubt?.6:.99,pairs[code].evidence,doubt,[candidate(pairs[other].value,.4,other+' '+pairs[other].value+' (other currency)')]),
  currency:field(code,doubt?.6:.99,doubt?'two currencies printed':'ticked on receipt',doubt,[candidate(other,.4,'other currency on slip')])
 };
}

/* ---------- merchant ---------- */
const NOT_MERCHANT=/\b(invoice|rechnung|receipt|kassenbon|kassabon|beleg|bonnr|belegnr|uid|atu\d+|vat|mwst|ust|tel|telefon|phone|fax|datum|date|time|uhrzeit|summe|gesamt|total|betrag|amount|zahlung|karte|card|cash|bar|change|rückgeld|steuer|tax|subtotal|zwischen|str\.|filiale|kasse|kassierer|bediener|danke|thank|welcome|willkommen|copy|kopie|duplicate|duplikat|transaction|approved|sale|verified|signature|currency|powered by|version|terminal|plot|near|opposite|adjacent)\b|(straße|strasse|gasse|platz|weg)\b|\b(street|road|avenue)\b/i;
const BUSINESS=/\b(hotel|inn|suites|resort|hostel|marriott|restaurant|ristorante|pizzeria|cafe|café|bistro|gasthof|gasthaus|bar & grill|markt|market|supermarket|mart|store|shop|apotheke|pharmacy|bäckerei|bakery|tankstelle|station|gmbh|ag|kg|ltd|llc|inc|pvt|e\.u\.|& co)(?![\p{L}])/iu;
const BRANDS=/\b(billa|spar|interspar|eurospar|hofer|lidl|aldi|penny|rewe|edeka|unimarkt|mpreis|dm|bipa|müller|obi|hornbach|ikea|mediamarkt|saturn|tesco|sainsbury|asda|walmart|costco|target|carrefour|mcdonald'?s|burger king|starbucks|subway|kfc|shell|omv|bp|eni|jet|marriott|hilton|ibis|accor|hyatt|decathlon|zara|h&m)(?![\p{L}])/iu;
const squash=t=>String(t).toLowerCase().replace(/0/g,'o').replace(/[^\p{L}\p{N}]/gu,'');
const tidyName=t=>t.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}.)]+$/gu,'').replace(/\s*[-–|]\s*(front( office| desk)?|reception|rezeption)\b.*$/i,'');
/* Every line competes. Position, print size, business words, the web address and shops you saved before all count. */
function detectMerchant(rows,known){
 const heights=rows.map(r=>r.h||0).filter(Boolean).sort((a,b)=>a-b),median=heights[Math.floor(heights.length/2)]||0;
 const all=rows.map(r=>r.text).join(' ');
 const domains=(all.match(/(?:www\.|@)([\p{L}\p{N}-]{3,})\./giu)||[]).map(d=>squash(d.replace(/^www\.|^@/i,'')));
 const saved=(known||[]).map(name=>({name,key:squash(name)})).filter(k=>k.key.length>=3);
 const head=Math.max(6,Math.ceil(rows.length*.4));
 const found=[];
 rows.forEach((r,i)=>{
  const t=r.text,key=squash(t);
  const mine=saved.find(k=>key===k.key||(k.key.length>=5&&key.includes(k.key)));
  if(mine){found.push({name:mine.name,score:20-i*.01,evidence:t});return}
  if(t.length<2||t.length>60||!/\p{L}{2}/u.test(t)||HOURS.test(t)||/\d{4,}|\d{1,2}:\d{2}|@|https?:|www\./i.test(t)||amountsIn(t).length)return;
  const brand=BRANDS.test(t),business=BUSINESS.test(t),web=domains.some(d=>key.includes(d)||(key.length>=4&&d.includes(key)));
  if(i>=head&&!web&&!brand)return;
  if(NOT_MERCHANT.test(t)&&!brand)return;
  if(t.match(/\p{L}/gu).length/t.replace(/\s/g,'').length<=.5)return;
  let score=Math.max(0,3-i*.35)+(brand?5:0)+(business?3:0)+(web?4:0)+(t===t.toUpperCase()?1:0);
  if(median&&r.h)score+=Math.max(0,Math.min(3,(r.h/median-1)*6));
  if(/[!?]$/.test(t))score-=2;
  found.push({name:tidyName(t),score,evidence:t});
 });
 if(!found.length)return emptyField();
 found.sort((a,b)=>b.score-a.score);
 const best=found[0],doubt=best.score<5&&found.length>1&&best.score-found[1].score<.5;
 return field(best.name,doubt?.6:best.score>=5?.95:.85,best.evidence,doubt,found.slice(1,3).map(f=>candidate(f.name,.4,f.evidence)));
}

/* ---------- items and categories ---------- */
const CATEGORY_WORDS={
 Transport:'fuel diesel petrol gasoline unleaded benzin kraftstoff super95 eurosuper parking parkgebühr parkschein taxi uber bus train bahn öbb ticket fahrkarte vignette maut toll shell omv bp jet tankstelle autowäsche',
 Travel:'marriott fairfield hilton hyatt ibis inn resort suites hotel hostel booking accommodation unterkunft nächtigung übernachtung flight flug airline airport reise zimmer room',
 Restaurants:'restaurant cafe café coffee kaffee cappuccino espresso latte pizza burger menu menü gasthaus gasthof gaststätte imbiss kebab sushi schnitzel pommes bier beer cola mcdonald starbucks bistro pub',
 Utilities:'strom electricity electric gasrechnung water wasserrechnung internet telekom mobilfunk heizung broadband magenta drei',
 Housing:'miete rent mortgage wohnung hausverwaltung möbel furniture ikea obi hornbach bauhaus baumarkt',
 Groceries:'supermarkt supermarket lebensmittel grocery billa spar interspar hofer lidl aldi penny rewe edeka tesco unimarkt milch milk brot bread semmel butter käse cheese joghurt yogurt eier eggs obst fruit gemüse vegetable fleisch meat wurst schinken nudeln pasta reis rice zucker sugar mehl flour banane banana apfel apple tomate tomato kartoffel potato schoko chocolate saft juice wasser'
};
const CATEGORY_LIST=Object.entries(CATEGORY_WORDS).map(([name,words])=>[name,words.split(' ')]);
/* Short words must match a whole word; longer ones may sit inside German compounds ("Bauernbrot"). */
function categoryOf(text){
 const tokens=String(text).toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
 let best='Other',score=0;
 CATEGORY_LIST.forEach(([name,words])=>{
  let s=0;words.forEach(w=>{if(tokens.some(t=>t===w||(w.length>=4&&(t.startsWith(w)||t.endsWith(w)))))s++});
  if(s>score){best=name;score=s}
 });
 return best;
}
const NOT_ITEM=/\b(sale|approved|currency|exchange|fx|card|merchant|mid|tid|batch|txn|rrn|aid|tvr|tsi|appr|app label|sub\s?-?total|zwischensumme|netto|brutto|mwst|ust|vat|tax|steuer|summe|gesamt\w*|total|amount due|balance|zahlbetrag|zu zahlen|rückgeld|rueckgeld|change|visa|mastercard|maestro|bankomat|kartenzahlung|receipt|rechnung|beleg|datum|date|thank you|danke|discount|rabatt|savings|rounding|rundung|tip|trinkgeld)\b/i;
function detectItems(rows,totalIndex){
 const items=[],end=totalIndex>=0?totalIndex:rows.length;
 let pending='';
 rows.slice(0,end).forEach(r=>{
  const text=repair(r.text);
  DATE_NUMERIC.lastIndex=0;
  if(HOURS.test(text)||RATE.test(text)||NOT_ITEM.test(labelText(text))||CASH.test(text)||PAID.test(text)||DATE_NUMERIC.test(text)){DATE_NUMERIC.lastIndex=0;pending='';return}
  const nums=amountsIn(text);
  if(!nums.length){pending=/\p{L}{3}/u.test(text)?text:'';return}
  const price=nums[nums.length-1];
  let name=text.slice(0,price.index)
   .replace(/\d+(?:[.,]\d+)?\s?(?:kg|g|stk|pcs)?\s?[x×@*]\s?\d+[.,]\d{2}(?:\s?\/\s?kg)?/gi,' ')
   .replace(/^\s*\d+\s?[x×*]\s+/i,'').replace(/(€|£|\$|¥|₹|\b[A-Z]{3}\b)\s*$/,'');
  name=clean(name.replace(/[|_~]+/g,' ')).replace(/[\s\-:.,*=]+$/,'');
  if(!/\p{L}{2}/u.test(name))name=clean(pending).replace(/[\s\-:.,*=]+$/,'');
  pending='';
  if(!price.negative&&/\p{L}{2}/u.test(name))items.push({name,price:price.value,category:categoryOf(name)});
 });
 return items;
}

/* ---------- assembly ---------- */
function candidate(value,confidence,evidence){return {value,confidence:clamp(confidence),evidence}}
function field(value,confidence,evidence,review,candidates){return {value,confidence:clamp(confidence),evidence,review:!!review,candidates:candidates||[]}}
function emptyField(){return {value:'',confidence:0,evidence:'',review:false,candidates:[]}}

function extract(data,options){
 options=options||{};
 const rows=makeRows(data);
 const hasCurrency=rows.some(r=>currenciesIn(r.text).length||AMBIGUOUS.some(a=>a[0].test(r.text)));
 const conversion=detectConversion(rows,options.preferredCurrency);
 const total=conversion?{field:conversion.amount,index:conversion.index}:detectTotal(rows,hasCurrency),amount=total.field;
 const currency=conversion?conversion.currency:detectCurrency(rows,total.index,options.preferredCurrency);
 const date=detectDate(rows,options.dateOrder||(currency.value==='USD'?'MDY':'DMY'));
 const merchant=detectMerchant(rows,options.knownMerchants);
 const lineItems=detectItems(rows,total.index);
 const items=[...new Set(lineItems.map(i=>i.name))];
 const sum=Math.round(lineItems.reduce((s,i)=>s+i.price,0)*100)/100;
 const itemsMatchTotal=!!amount.value&&lineItems.length>0&&Math.abs(sum-amount.value)<.005;
 if(itemsMatchTotal){amount.confidence=.99;amount.review=false}
 const description=items.length?field(items.join(', '),itemsMatchTotal?.95:.75,items.join(' | '),!itemsMatchTotal):emptyField();
 let category=categoryOf(merchant.value);
 if(category==='Other'){
  const weight={};lineItems.forEach(i=>{if(i.category!=='Other')weight[i.category]=(weight[i.category]||0)+i.price});
  category=Object.keys(weight).sort((a,b)=>weight[b]-weight[a])[0]||categoryOf(rows.map(r=>r.text).join(' '));
 }
 return {date,amount,currency,merchant,description,category,items,lineItems,itemsMatchTotal,lineCount:rows.length,version:VERSION};
}

/* Keep the better value of each field from two OCR passes over the same receipt. */
function merge(a,b){
 const out=Object.assign({},a);
 ['date','amount','currency','merchant','description'].forEach(k=>{
  const x=a[k],y=b[k];
  if(!y.value)return;
  if(!x.value||y.confidence>x.confidence)out[k]=y;
  else if(k==='amount'&&x.value!==y.value&&x.confidence<.98)out[k]=Object.assign({},x,{review:true,candidates:x.candidates.concat(candidate(y.value,y.confidence,y.evidence))});
 });
 if(out.description===b.description){out.items=b.items;out.lineItems=b.lineItems}
 if(out.category==='Other')out.category=b.category;
 return out;
}

const toText=data=>makeRows(data).map(r=>r.text).join('\n');
const api={extract,toText,merge,parseMoney,parseDateToken,categoryOf,VERSION};
if(typeof module!=='undefined'&&module.exports)module.exports=api;
root.ReceiptScanner=api;
})(typeof window!=='undefined'?window:globalThis);
