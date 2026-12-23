#!/usr/bin/env bash
set -euo pipefail
mkdir -p native-qa
collect() {
  status=$?
  trap - EXIT
  set +e
  timeout 10s adb shell pkill -2 screenrecord
  timeout 10s adb logcat -d > native-qa/logcat.txt 2>&1
  timeout 10s adb shell dumpsys webviewupdate > native-qa/webview.txt 2>&1
  timeout 20s adb pull /sdcard/Download/arhiv-qa native-qa/screenshots
  python3 - <<'PY'
import hashlib, json, re, zipfile
from pathlib import Path
apk = Path("android/app/build/outputs/apk/release/app-release.apk")
if apk.exists():
    with zipfile.ZipFile(apk) as z:
        hashes = {n: hashlib.sha256(z.read(n)).hexdigest() for n in sorted(z.namelist())
                  if not re.fullmatch(r"META-INF/(MANIFEST\.MF|[^/]+\.(RSA|SF|DSA|EC))", n)}
    Path("native-qa/release-entries.json").write_text(json.dumps(hashes, indent=2))
PY
  exit "$status"
}
trap collect EXIT
adb shell wm size 720x1560
adb shell wm density 280
adb shell cmd connectivity airplane-mode enable
adb shell svc wifi disable
adb shell svc data disable
adb install -r android/app/build/outputs/apk/release/app-release.apk
adb install -r android/app/build/outputs/apk/androidTest/release/app-release-androidTest.apk
adb shell mkdir -p /sdcard/Download/arhiv-qa
adb shell screenrecord --size 720x1560 --bit-rate 1000000 --time-limit 120 /sdcard/Download/arhiv-qa/native-flow.mp4 >native-qa/recording.txt 2>&1 &
runner=com.solunman.arhiv.test/androidx.test.runner.AndroidJUnitRunner
adb logcat -c
adb shell am instrument -w -r -e class com.solunman.arhiv.NativeSmokeTest#gameFlow "$runner" | tee native-qa/game-flow.txt
grep -q 'OK (1 test)' native-qa/game-flow.txt
if grep -Eq 'FAILURES|INSTRUMENTATION_FAILED|shortMsg=Process crashed' native-qa/game-flow.txt; then
  exit 1
fi
adb shell am force-stop com.solunman.arhiv
adb shell am instrument -w -r -e class com.solunman.arhiv.NativeSmokeTest#reopenSavedGame "$runner" | tee native-qa/reopen.txt
grep -q 'OK (1 test)' native-qa/reopen.txt
if grep -Eq 'FAILURES|INSTRUMENTATION_FAILED|shortMsg=Process crashed' native-qa/reopen.txt; then
  exit 1
fi
adb shell dumpsys package com.solunman.arhiv > native-qa/package.txt
echo 'PASS: both native instrumentation runs' | tee native-qa/result.txt
