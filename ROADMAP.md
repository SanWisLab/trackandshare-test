# Receipt scanner roadmap

Goal: a generic scanner for English and German receipts in any currency that finds date, total, shop and the kind of items, also on poor scans. All processing stays on the device; no online AI services.

## In main
- PR31 and earlier: Tesseract.js OCR on the raw photo with a first rule-based parser.

## This PR (step 1)
- Photo clean-up: crop, shadow removal, contrast, straightening.
- New parser (v3): total, currency, date, shop, items and categories; doubtful fields are highlighted.
- Service worker loads new versions first, so testing is not stuck on old files.

## Next (step 2)
- PaddleOCR in the browser, compared with Tesseract on the same test receipts.
- Host the OCR engine and language data with the app (still downloaded from a CDN today).
- Learn shop names and categories from your corrections, stored on the device.

## How to report a problem
Note the field that was wrong, what it should have been, and the scanner version shown after the scan. No receipt image is needed.
