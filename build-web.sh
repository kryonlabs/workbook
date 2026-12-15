#!/bin/sh
set -eu
cd "$(dirname "$0")/../../ziran"
engine=${WORKBOOK_ENGINE_DIR:-"$PWD/../harmony/harmony/native/linux/sessions"}
if [ ! -f "$engine/workbook__engine.c" ]; then
  echo "Set WORKBOOK_ENGINE_DIR to the Workbook C engine and headers" >&2
  exit 1
fi
host=$PWD/../kryon/workbook/src
export EMCC_CFLAGS="${EMCC_CFLAGS:-} -idirafter $engine -sSTACK_SIZE=16777216 --pre-js=$host/objects/xml.js --pre-js=$host/browser-ods.js --pre-js=$host/browser-host.js"
exec ./ziran build ../kryon/workbook/src/browser.tsx --target web -o "$PWD/site-kryon/live/workbook/index"
