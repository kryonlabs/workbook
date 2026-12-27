#!/bin/sh
set -eu
cd "$(dirname "$0")"
mkdir -p build/web
../../ziran/ziran/ziran build src/browser.tsx --target zx -o build/browser.zx
export EMCC_CFLAGS="${EMCC_CFLAGS:-} -sSTACK_SIZE=16777216 --post-js=$PWD/src/browser-host.js"
exec ../../ziran/ziran/ziran build build/browser.zx --target web -o build/web/index
