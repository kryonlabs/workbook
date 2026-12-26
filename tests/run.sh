#!/bin/sh
set -eu
cd "$(dirname "$0")"
export WORKBOOK_SAMPLES=${1:?Pass the absolute path to the Workbook sample directory}
node browser-cells.mjs
output=$(mktemp -d "${TMPDIR:-/tmp}/workbook.XXXXXXXX")
trap 'rm -rf -- "$output"' EXIT
TMPDIR=$output ../../../ziran/ziran run .
