#!/bin/bash
# Local APK build for the Atlas Android wrapper.
# Uses the Android build-tools + platform jars directly (no Gradle) so it can run
# anywhere with a JDK. CI uses Gradle instead; both produce the same app.
set -euo pipefail

BT=${BT:-/tmp/sdk/bt/android-14}
AJ=${AJ:-/tmp/sdk/pf/android-34/android.jar}
HERE=$(cd "$(dirname "$0")" && pwd)
cd "$HERE"

rm -rf build
mkdir -p build/gen build/classes build/dex build/out

python3 - <<'PY'
m = open('app/src/main/AndroidManifest.xml').read()
m = m.replace(
    '<manifest xmlns:android="http://schemas.android.com/apk/res/android">',
    '<manifest xmlns:android="http://schemas.android.com/apk/res/android" package="com.ahmedkassab.atlas">')
open('build/AndroidManifest.xml', 'w').write(m)
PY

"$BT/aapt2" compile --dir app/src/main/res -o build/res.zip
"$BT/aapt2" link -o build/app-unsigned.apk -I "$AJ" \
  --manifest build/AndroidManifest.xml -R build/res.zip \
  --java build/gen --auto-add-overlay \
  --min-sdk-version 24 --target-sdk-version 34 \
  --version-code 1 --version-name 1.0.0

javac --release 11 -classpath "$AJ" -d build/classes \
  $(find app/src/main/java build/gen -name '*.java')

"$BT/d8" --lib "$AJ" --min-api 24 --output build/dex $(find build/classes -name '*.class')

cd build/dex && zip -q ../app-unsigned.apk classes.dex && cd "$HERE"

"$BT/zipalign" -f 4 build/app-unsigned.apk build/out/app-aligned.apk

: "${ATLAS_KEYSTORE_PASSWORD:?set ATLAS_KEYSTORE_PASSWORD}"
: "${ATLAS_KEY_PASSWORD:?set ATLAS_KEY_PASSWORD}"
"$BT/apksigner" sign --ks "${ATLAS_KEYSTORE:-atlas-release.jks}" \
  --ks-pass env:ATLAS_KEYSTORE_PASSWORD --key-pass env:ATLAS_KEY_PASSWORD \
  --min-sdk-version 24 --v1-signing-enabled true --v2-signing-enabled true \
  --out build/out/Atlas.apk build/out/app-aligned.apk

echo "--- apksigner verify"
"$BT/apksigner" verify --print-certs build/out/Atlas.apk

echo "--- badging"
"$BT/aapt2" dump badging build/out/Atlas.apk | head -20

ls -l build/out/Atlas.apk
sha256sum build/out/Atlas.apk
