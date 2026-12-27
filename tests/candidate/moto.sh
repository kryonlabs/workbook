#!/bin/sh
# Isolated Moto test only. Never replace an existing installation.
set -eu
cd "$(dirname "$0")"
exec 9>"$HOME/.cache/harmony/moto.lock"
flock -w 600 9
package=xyz.waozi.workbook.candidate.test
aapt dump badging build/screen.apk | grep -F "package: name='$package'"
unzip -p build/screen.apk assets/app.zx | cmp - build/screen.zx
phone() { adb -s ZE2223BQZT "$@"; }
[ "$(phone get-state)" = device ]
[ "$(phone shell getprop ro.serialno)" = ZE2223BQZT ]
existing=$(phone shell pm list packages "$package")
[ -z "$existing" ] || { echo 'Test package already present' >&2; exit 1; }
phone install build/screen.apk
cleanup() {
  phone uninstall "$package"
  remaining=$(phone shell pm list packages "$package")
  [ -z "$remaining" ]
}
trap cleanup EXIT
# Only cancel a system activity after this test requested it. Never select a
# file, enter a destination, choose a printer or inspect the displayed content.
marker() {
  attempt=0
  until phone logcat -d --pid="$pid" -T "$started" | grep -F "$1"; do
    attempt=$((attempt + 1))
    [ "$attempt" -lt 45 ] && [ "$(phone shell pidof "$package")" = "$pid" ] || exit 1
    sleep 1
  done
}
focused() {
  phone shell dumpsys window windows | grep 'mCurrentFocus=' | grep -Eq "$1"
}
wait_focus() {
  attempt=0
  until focused "$1"; do
    attempt=$((attempt + 1))
    [ "$attempt" -lt 20 ] && [ "$(phone shell pidof "$package")" = "$pid" ] || exit 1
    sleep 1
  done
}
cancel_dialog() {
  marker "Checking dialog $1"
  wait_focus "$2"
  sleep 1
  focused "$2" && [ "$(phone shell pidof "$package")" = "$pid" ] || exit 1
  phone shell input keyevent BACK
}
for stage in saved restarted; do
  started=$(phone shell 'date +%s.000')
  phone shell am start -W -n "$package/com.ziran.app.ZxActivity"
  pid=$(phone shell pidof "$package")
  [ -n "$pid" ]
  marker "Workbook XLSX $stage 642"
  marker 'Four Gnumeric files and pivot verified'
  source=$(phone shell run-as "$package" find . -name acceptance.xlsx | grep '/acceptance.xlsx$')
  [ -n "$source" ]
  if [ "$stage" = saved ]; then
    phone shell run-as "$package" touch "${source%/*}/test-dialogs"
  else
    chooser='com[.](android|google[.]android)[.]documentsui/'
    cancel_dialog 'Open' "$chooser"
    cancel_dialog 'Save As' "$chooser"
    marker 'Both file dialogs cancelled with edit pending'
    cancel_dialog 'Print preview' 'com[.]android[.]printspooler/'
    wait_focus 'xyz[.]waozi[.]workbook[.]candidate[.]test/'
    echo 'Android file dialogs and print preview cancelled'
  fi
  [ "$(phone shell pidof "$package")" = "$pid" ]
  phone shell am force-stop "$package"
done
