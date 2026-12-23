#!/usr/bin/env bash
set -euo pipefail
mkdir -p native-qa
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
