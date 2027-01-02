# Receipt scanner roadmap

Goal: a generic scanner for English and German receipts in any currency that finds date, total, shop and the kind of items, also on poor scans. All processing stays on the device; no online AI services.

## In main
- PR32: photo clean-up, parser v3, highlighted doubtful fields, cache fix.
- PR33: PaddleOCR on the device, Tesseract fallback, "Show scanned text".

## This PR (scanner v4.1)
- Card slips with two currencies: the ticked currency and its amount are used; exchange rate lines are ignored.
- Shop name is scored (position, print size, business words, known chains, web address, shops you saved before) instead of taking the top line.
- Opening hours are no longer read as shop names or prices.

## Next
- Currency mixing in totals, zero overview balance, family rename, "today" date.
- Backup and restore; deploy only when tests pass.
- Learn item categories from your corrections.

## How to report a problem
Note the field that was wrong, what it should have been, and the reader and scanner version shown after the scan. "Show scanned text" helps; remove private details before sharing it. No receipt image is needed.
