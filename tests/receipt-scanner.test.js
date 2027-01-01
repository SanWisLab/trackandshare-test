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
