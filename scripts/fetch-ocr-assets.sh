#!/usr/bin/env bash
# Downloads the on-device OCR engine and models into vendor/ocr, at pinned and checksum-verified versions.
# Run by the deploy workflow. For local testing run it once: bash scripts/fetch-ocr-assets.sh
# Downloads stay in a temporary folder that the system cleans up.
set -euo pipefail
out="$(cd "$(dirname "$0")/.." && pwd)/vendor/ocr"
tmp="$(mktemp -d)"
fetch() { # package version sha512 folder
  mkdir -p "$tmp/$4"
  (
    cd "$tmp/$4"
    file="$(npm pack "$1@$2" --silent)"
    [ "sha512-$(openssl dgst -sha512 -binary "$file" | base64 -w0)" = "$3" ] || { echo "Checksum mismatch: $1@$2" >&2; exit 1; }
    tar xzf "$file"
  )
}
fetch onnxruntime-web 1.22.0 'sha512-Ud/+EBo6mhuaQWt/OjaOk0iNWjXqJoeeMFr6xQEERZdIZH2OWpGzuujz7lfuOBjUa6TEE/sc4nb7Da5dNL34fg==' ort
fetch @img-text-selection/model-ppocrv6-small 1.1.0 'sha512-VWZZx4TYvoKham2Do2QLREtMir9sMXlaYb5beLCZpBIjEEKQ2G3Bfc3uQJ1yzDr9JUdu6+geHBoSA/cQcZdQ/g==' model
mkdir -p "$out"
cp "$tmp"/ort/package/dist/{ort.wasm.min.js,ort-wasm-simd-threaded.mjs,ort-wasm-simd-threaded.wasm} "$out"/
cp "$tmp"/model/package/{det.onnx,rec.onnx,dictionary.json,LICENSE} "$out"/
echo "OCR assets ready in $out"
