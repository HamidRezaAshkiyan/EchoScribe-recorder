#!/bin/bash
set -eu
export LC_ALL=C TZ=UTC
umask 022
cd "$(dirname "$0")"
tools=${TOOLS:-${ANDROID_HOME:-}/build-tools/35.0.0}
jar=${ANDROID_JAR:-${ANDROID_HOME:-}/platforms/android-35/android.jar}
if [ "${UNSIGNED:-0}" != 1 ]; then
 : "${KEYSTORE:?Set KEYSTORE to a private Android signing keystore}"
 : "${KS_PASS:?Set KS_PASS}"
fi
mkdir -p build
dir=$(mktemp -d "$PWD/build/temp.XXXXXX")
trap 'rm -rf "$dir"' EXIT
mkdir "$dir/classes" "$dir/assets" "$dir/generated"
cp -R docs/. android/assets/. "$dir/assets/"
# Normalize copied asset timestamps before packaging.
find "$dir/assets" -exec touch -h -t 198001010000 {} +
"$tools/aapt" package -f -m -M android/AndroidManifest.xml -S android/res -A "$dir/assets" -I "$jar" \
  -J "$dir/generated" -F "$dir/raw.apk"
if [ -n "${ECJ:-}" ]; then
 java -jar "$ECJ" -1.8 -proc:none -classpath "$jar" -d "$dir/classes" android/*.java "$dir/generated/app/echoscribe/local/R.java"
else
 javac -source 8 -target 8 -classpath "$jar" -d "$dir/classes" android/*.java "$dir/generated/app/echoscribe/local/R.java"
fi
"$tools/d8" --min-api 26 --lib "$jar" --output "$dir" "$dir"/classes/app/echoscribe/local/*.class
touch -t 198001010000 "$dir/classes.dex"
(cd "$dir" && zip -X -q raw.apk classes.dex)
"$tools/zipalign" -f 4 "$dir/raw.apk" "$dir/aligned.apk"
if [ "${UNSIGNED:-0}" = 1 ]; then
 mv "$dir/aligned.apk" build/EchoScribe-unsigned.apk
else
 "$tools/apksigner" sign --ks "$KEYSTORE" --ks-pass env:KS_PASS --out build/EchoScribe.apk "$dir/aligned.apk"
 "$tools/apksigner" verify --verbose build/EchoScribe.apk
fi
