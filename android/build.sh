#!/usr/bin/env bash
# Builds hora-universal.apk with plain SDK tools (no Gradle). No native code, so one APK runs on every ABI.
set -euo pipefail
cd "$(dirname "$0")/.."
: "${ANDROID_HOME:?Set ANDROID_HOME to the Android SDK}"
sdk="$ANDROID_HOME/platforms/android-37.2/android.jar"
bt="$ANDROID_HOME/build-tools/37.0.0"
out="${HORA_OUT:-$PWD/build/android}"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir -p "$out" "$work"/{assets,res/drawable-nodpi,classes,dex}
cp index.html landing.css landing.js manifest.webmanifest "$work/assets/"
cp -R app fonts icons "$work/assets/"
cp icons/icon-192.png "$work/res/drawable-nodpi/launcher.png"
# A fixed key (HORA_KEYSTORE) lets each new APK install over the last one.
if [[ -z "${HORA_KEYSTORE:-}" || ! -f "$HORA_KEYSTORE" ]]; then
  HORA_KEYSTORE="$work/throwaway.p12"
  keytool -genkeypair -keystore "$HORA_KEYSTORE" -storetype PKCS12 -storepass android -alias hora \
    -keyalg RSA -keysize 3072 -validity 10000 -dname "CN=Hora throwaway" >/dev/null
  echo "warning: signed with a throwaway key; updates will need an uninstall" >&2
fi
export HORA_STORE_PASS="${HORA_STORE_PASS:-android}"
"$bt/aapt2" compile --dir "$work/res" -o "$work/resources.zip"
"$bt/aapt2" link -I "$sdk" --manifest android/AndroidManifest.xml \
  -A "$work/assets" -o "$work/base.apk" "$work/resources.zip"
javac -source 8 -target 8 -Xlint:-options -bootclasspath "$sdk:$bt/core-lambda-stubs.jar" -d "$work/classes" \
  android/src/com/hassanahmad/hora/MainActivity.java
mapfile -t classes < <(find "$work/classes" -name '*.class' | sort)
"$bt/d8" --min-api 26 --lib "$sdk" --output "$work/dex" "${classes[@]}"
cp "$work/base.apk" "$work/app.apk"
(cd "$work/dex" && zip -q "$work/app.apk" classes.dex)
"$bt/zipalign" -P 16 -f 4 "$work/app.apk" "$work/aligned.apk"
apk="$out/hora-universal.apk"
"$bt/apksigner" sign --v4-signing-enabled false --ks "$HORA_KEYSTORE" --ks-key-alias hora \
  --ks-pass env:HORA_STORE_PASS --key-pass env:HORA_STORE_PASS --out "$apk" "$work/aligned.apk"
"$bt/apksigner" verify "$apk"
"$bt/aapt" dump badging "$apk" | awk '/^(package:|targetSdkVersion:|application-label:)/'
