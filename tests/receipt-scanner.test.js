const test = require('node:test');
const assert = require('node:assert/strict');
const { extract, parseMoney, parseDateToken } = require('../receipt-scanner.js');

function line(text, y, confidence = 96, x0 = 12, x1 = 360) {
  return { text, confidence, bbox: { x0, y0: y, x1, y1: y + 10 } };
}
function receipt(lines) { return { lines }; }

test('recognises a typical Austrian receipt with a separate total label and value', () => {
  const result = extract(receipt([
    line('SPAR MARKT', 10),
    line('Datum: 31.12.2026', 30),
    line('Milch 1,29', 60),
    line('Brot 2,50', 80),
    line('MwSt 20% 0,63', 110),
    line('Gesamtbetrag', 130),
    line('12,34 EUR', 142),
    line('Bar gegeben 20,00', 170)
  ]));
  assert.equal(result.date.value, '2026-12-31');
  assert.equal(result.amount.value, 12.34);
  assert.equal(result.merchant.value, 'SPAR MARKT');
  assert.match(result.description.value, /Milch/);
  assert.match(result.description.value, /Brot/);
  assert.doesNotMatch(result.description.value, /MwSt|Bar gegeben/);
});

test('accepts a clear printed date without a label but does not guess an amount', () => {
  const result = extract(receipt([
    line('MARKT SHOP', 10), line('31.12.2026', 30),
    line('Milk 1,29', 70), line('Bread 2,50', 90),
    line('Customer number 9988', 130)
  ]));
  assert.equal(result.date.value, '2026-12-31');
  assert.equal(result.amount.value, '');
});

test('rejects impossible dates and due dates', () => {
  const result = extract(receipt([
    line('SHOP NAME', 10), line('Belegdatum 31.02.2026', 30),
    line('Fällig am 02.01.2027', 50), line('Gesamtbetrag 8,90 EUR', 130)
  ]));
  assert.equal(result.date.value, '');
  assert.equal(result.amount.value, 8.9);
});

test('handles German and English grouped decimal amounts', () => {
  assert.equal(parseMoney('1.234,56'), 1234.56);
  assert.equal(parseMoney('1,234.56'), 1234.56);
  assert.equal(parseMoney('12 345,67'), 12345.67);
  assert.equal(parseMoney("12'345.67"), 12345.67);
});

test('does not impose an arbitrary maximum receipt amount', () => {
  assert.equal(parseMoney('125.678,90'), 125678.90);
  const result = extract(receipt([
    line('BUSINESS SUPPLIES LTD', 10),
    line('Invoice date 05.01.2027', 30),
    line('Total amount due', 130),
    line('125.678,90 EUR', 142)
  ]));
  assert.equal(result.amount.value, 125678.90);
});

test('uses date labels and neighbouring total labels rather than largest number', () => {
  const result = extract(receipt([
    line('SHOP ALPHA', 10),
    line('Receipt date 04/01/2027', 30),
    line('Item A 89,00', 70),
    line('VAT 20% 17,80', 110),
    line('Grand Total', 140),
    line('106,80 EUR', 152),
    line('Cash 120,00', 180),
    line('Change 13,20', 200)
  ]));
  assert.equal(result.date.value, '2027-01-04');
  assert.equal(result.amount.value, 106.8);
});

test('supports OCR word boxes by rebuilding visual rows', () => {
  const words = [
    ['MARKET', 12, 10], ['NOVA', 95, 10],
    ['Date:', 12, 30], ['08.01.2027', 80, 30],
    ['TOTAL', 12, 140], ['23,40', 300, 140], ['EUR', 340, 140]
  ].map(([text, x, y]) => ({ text, confidence: 97, bbox: { x0:x, y0:y, x1:x+45, y1:y+10 } }));
  const result = extract({ words });
  assert.equal(result.date.value, '2027-01-08');
  assert.equal(result.amount.value, 23.4);
  assert.equal(result.merchant.value, 'MARKET NOVA');
});

test('date order can be configured for markets using month/day/year', () => {
  assert.equal(parseDateToken('04/05/2027', 'MDY'), '2027-04-05');
  assert.equal(parseDateToken('04/05/2027', 'DMY'), '2027-05-04');
});

test('plain OCR text can extract a clear date but does not invent an amount without currency', () => {
  const result = extract({ text: 'RANDOM SHOP\n01.01.2027\nmilk 1,20\n999999' });
  assert.equal(result.date.value, '2027-01-01');
  assert.equal(result.amount.value, '');
  assert.equal(result.merchant.value, 'RANDOM SHOP');
});


test('does not mistake a receipt year or bare identifier for an amount', () => {
  const result = extract(receipt([
    line('MARKET NOVA', 10),
    line('Receipt number 2027', 30),
    line('Customer 998877', 60),
    line('Receipt date 08.01.2027', 90)
  ]));
  assert.equal(result.amount.value, '');
});


test('allows brand names containing digits, such as 7-Eleven', () => {
  const result = extract(receipt([
    line('7-ELEVEN', 10),
    line('Receipt date 08.01.2027', 30),
    line('Total 4,50 EUR', 130)
  ]));
  assert.equal(result.merchant.value, '7-ELEVEN');
  assert.equal(result.amount.value, 4.5);
});

const plain = text => extract({ text: text.trim() });

test('keeps item prices and cash lines out of the total (German)', () => {
  const r = plain(`
BILLA AG
Hauptplatz 5
9560 Feldkirchen
Milch 3,5% 1L 1,49 A
Bauernbrot 3,29 A
Bananen 0,842 kg x 1,99 1,68 A
SUMME EUR 6,46
BAR 10,00
Rueckgeld 3,54
MwSt 10% 0,59
02.01.2027 14:32`);
  assert.equal(r.amount.value, 6.46);
  assert.equal(r.currency.value, 'EUR');
  assert.equal(r.date.value, '2027-01-02');
  assert.equal(r.merchant.value, 'BILLA AG');
  assert.deepEqual(r.items, ['Milch 3,5% 1L', 'Bauernbrot', 'Bananen']);
  assert.equal(r.category, 'Groceries');
  assert.equal(r.itemsMatchTotal, true);
});

test('English receipts: month names, pounds and dollars', () => {
  const uk = plain('TESCO\n2 January 2027\nBread £1.10\nEggs £2.40\nTOTAL £3.50');
  assert.equal(uk.date.value, '2027-01-02');
  assert.equal(uk.currency.value, 'GBP');
  assert.equal(uk.amount.value, 3.5);
  const us = plain("JOE'S DINER\n03/04/2027\nBurger $9.00\nCoffee $3.00\nTax $0.96\nTotal $12.96");
  assert.equal(us.currency.value, 'USD');
  assert.equal(us.date.value, '2027-03-04');
  assert.equal(us.date.review, true);
  assert.equal(us.amount.value, 12.96);
  assert.equal(us.category, 'Restaurants');
});

test('other currencies, with and without decimals', () => {
  for (const [line, code, value] of [
    ['TOTAL CHF 12.50', 'CHF', 12.5], ['Total ₹1,249.00', 'INR', 1249],
    ['TOTAL 4 590 Ft', 'HUF', 4590], ['SUMME 45,90 zł', 'PLN', 45.9],
    ['TOTAL AED 75.25', 'AED', 75.25], ['Total ¥1200', 'JPY', 1200]
  ]) {
    const r = plain('CITY SHOP\n' + line);
    assert.equal(r.currency.value, code, line);
    assert.equal(r.amount.value, value, line);
  }
});

test('ambiguous symbols follow the preferred currency and ask for review', () => {
  const r = extract({ text: 'SHOP\nTotal $5.00' }, { preferredCurrency: 'CAD' });
  assert.equal(r.currency.value, 'CAD');
  assert.equal(r.currency.review, true);
});

test('tolerates typical OCR damage', () => {
  const r = plain('MARKT\nSUMNE EUR 1O, 5O');
  assert.equal(r.amount.value, 10.5);
});

test('words such as ALL and TOP are not currencies', () => {
  assert.equal(plain('TOP SHOP\nALL ITEMS\nTOTAL 5,00').currency.value, '');
});

test('German month names', () => {
  assert.equal(plain('SHOP\n3. März 2027').date.value, '2027-03-03');
  assert.equal(plain('SHOP\n2. Jänner 2027').date.value, '2027-01-02');
});

/* Invented data in the layout of a hotel card slip that offers two currencies. */
const slip = mark => plain(`
GRAND PALM INN - Front
Office 1
12 SAMPLE ROAD 100001
DUPLICATE
DATE: 05-03-2026 TIME: 10:11:12
Transaction Approved
Sale
FX RATE:
1 INR = 0.0100000 EUR
SELECT [X] TRANSACTION
CURRENCY :
11 INR AMOUNT EUR AMOUNT ${mark}
INR 50000.00 EUR 500.00
INR 50000.00 EUR 500.00
This currency conversion service
MERCHANT COPY`);

test('two-currency card slip uses the ticked currency', () => {
  const r = slip('[X]');
  assert.equal(r.amount.value, 500);
  assert.equal(r.currency.value, 'EUR');
  assert.equal(r.amount.review, false);
  assert.equal(r.amount.candidates[0].value, 50000);
  assert.equal(r.merchant.value, 'GRAND PALM INN');
  assert.equal(r.category, 'Travel');
  assert.deepEqual(r.items, []);
});

test('two currencies without a readable tick are flagged for checking', () => {
  assert.equal(slip('').amount.review, true);
});

test('finds the shop below opening hours and a greeting', () => {
  const r = plain(`
Öffnungszeiten:
Mo - Fr 08.00 - 18.00 Uhr
Welcome!
Bäckerei Sonnenschein GmbH
Semmel 0,80
Kaffee 2,90
SUMME EUR 3,70`);
  assert.equal(r.merchant.value, 'Bäckerei Sonnenschein GmbH');
  assert.equal(r.amount.value, 3.7);
  assert.deepEqual(r.items, ['Semmel', 'Kaffee']);
});

test('recognises a shop you saved before, wherever it is printed', () => {
  const r = extract({ text: 'Happy days\nsince 1990\nBlue Door\nTea 2.00\nTotal 2.00 EUR' }, { knownMerchants: ['Blue Door'] });
  assert.equal(r.merchant.value, 'Blue Door');
});

test('uses the web address to pick the shop name', () => {
  const r = plain('Fresh every day\nKORNHAUS\nApple 1,00\nTotal 1,00 EUR\nwww.kornhaus.at');
  assert.equal(r.merchant.value, 'KORNHAUS');
});
