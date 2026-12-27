#!/bin/sh
# Invoke from the repository root inside ../../ziran/ziran/tools/private-app.
set -eu
test "$HARMONY_DESKTOP_RECOVERY" = 0 && test -n "$ZX_NAMESPACE_ROOT" || exit 2
export WORKBOOK_DIR=$HOME/test WORKBOOK_PROFILE=workbook ZIRAN_ROOT=$(realpath ../../ziran/ziran)
build/workbook &
app=$!
trap 'kill "$app" 2>/dev/null || true' EXIT
win=$(timeout 20 xdotool search --sync --onlyvisible --name workbook.gnumeric | head -1)
test -n "$win"
xdotool windowfocus "$win"
sleep 0.5
xdotool key --delay 80 4 2 Return
file=$WORKBOOK_DIR/workbook.gnumeric
for i in $(seq 1 40); do
  if test -s "$file" && gzip -dc "$file" | grep -q '>42<'; then
    echo 'Native edit and Gnumeric autosave passed'
    exit 0
  fi
  sleep 0.15
done
exit 1
