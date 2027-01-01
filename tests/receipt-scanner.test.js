const test = require('node:test');
const assert = require('node:assert/strict');
const { extract } = require('../receipt-scanner.js');

function line(text, y, confidence = 96) {
  return { text, confidence, bbox: { x0: 12, y0: y, x1: 360, y1: y + 10 } };
}
function receipt(lines) { return { lines }; }

test('extracts labelled Austrian receipt date, payable total, merchant and priced items', () => {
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

test('does not auto-fill an unlabelled date or random unlabelled amount', () => {
  const result = extract(receipt([
    line('MARKT SHOP', 10),
    line('31.12.2026', 30),
    line('Milk 1,29', 70),
    line('Bread 2,50', 90),
    line('Customer number 9988', 130)
  ]));
  assert.equal(result.date.value, '');
  assert.equal(result.amount.value, '');
});

test('rejects impossible calendar dates and due dates', () => {
  const result = extract(receipt([
    line('SHOP NAME', 10),
    line('Belegdatum 31.02.2026', 30),
    line('Fällig am 02.01.2027', 50),
    line('Gesamtbetrag 8,90', 130)
  ]));
  assert.equal(result.date.value, '');
  assert.equal(result.amount.value, 8.9);
});

test('handles German and English grouped decimal amounts', () => {
  const german = extract(receipt([
    line('SHOP', 10), line('Total', 100), line('1.234,56 EUR', 112)
  ]));
  const english = extract(receipt([
    line('SHOP', 10), line('Grand Total', 100), line('1,234.56 USD', 112)
  ]));
  assert.equal(german.amount.value, 1234.56);
  assert.equal(english.amount.value, 1234.56);
});
