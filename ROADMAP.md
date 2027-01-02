# Receipt scanner roadmap

Goal: a generic scanner for English and German receipts in any currency that finds date, total, shop and the kind of items, also on poor scans. All processing stays on the device; no online AI services.

## In main
- PR32: photo clean-up, parser v3, highlighted doubtful fields, cache fix.

## This PR (scanner v4)
- PaddleOCR (PP-OCRv6 small) runs on the device and is the default reader; Tesseract stays selectable and is the fallback.
- The levelled original photo is read first, the cleaned photo only if something is unclear.
- "Show scanned text" to see whether a mistake comes from reading or from understanding.
- Engine and models are downloaded at deploy time (pinned and checksum-verified) and served from the app's own site. Models: official PP-OCRv6 weights, repackaged on npm by a third party (@img-text-selection/model-ppocrv6-small).
- Local testing: run `bash scripts/fetch-ocr-assets.sh` once.

## Next
- Currency mixing in totals, zero overview balance, family rename, "today" date.
- Backup and restore; deploy only when tests pass.
- Learn shop names and categories from your corrections.

## How to report a problem
Note the field that was wrong, what it should have been, and the reader and scanner version shown after the scan. "Show scanned text" helps; remove private details before sharing it. No receipt image is needed.
