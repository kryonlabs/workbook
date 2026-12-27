#!/bin/sh
# Isolated Moto test only. Never replace an existing installation.
set -eu
cd "$(dirname "$0")"
exec 9>"$HOME/.cache/harmony/moto.lock"
flock -w 600 9
package=xyz.waozi.workbook.candidate.test
aapt dump badging build/screen.apk | grep -F "package: name='$package'"
phone() { adb -s ZE2223BQZT "$@"; }
[ "$(phone get-state)" = device ]
existing=$(phone shell pm list packages "$package")
[ -z "$existing" ] || { echo 'Test package already present' >&2; exit 1; }
phone install build/screen.apk
cleanup() {
  phone uninstall "$package"
  remaining=$(phone shell pm list packages "$package")
  [ -z "$remaining" ]
}
trap cleanup EXIT
for stage in saved restarted; do
  phone shell am start -W -n "$package/com.ziran.app.ZxActivity"
  pid=$(phone shell pidof "$package")
  [ -n "$pid" ]
  attempt=0
  until phone logcat -d --pid="$pid" -t 300 | grep -F "Workbook XLSX $stage 642"; do
    attempt=$((attempt + 1))
    [ "$attempt" -lt 45 ] && [ "$(phone shell pidof "$package")" = "$pid" ] || exit 1
    sleep 1
  done
  phone shell run-as "$package" find . -name acceptance.xlsx | grep '/acceptance.xlsx$'
  phone logcat -d --pid="$pid" | grep -F "Four legacy files and pivot verified"
  [ "$(phone shell pidof "$package")" = "$pid" ]
  phone shell am force-stop "$package"
done
