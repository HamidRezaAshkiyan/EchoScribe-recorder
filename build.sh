#!/bin/bash
set -eu
cd "$(dirname "$0")"
tools=${TOOLS:-${ANDROID_HOME:-}/build-tools/35.0.0}
jar=${ANDROID_JAR:-${ANDROID_HOME:-}/platforms/android-35/android.jar}
: "${KEYSTORE:?Set KEYSTORE to a private Android signing keystore}"
: "${KS_PASS:?Set KS_PASS}"
mkdir -p build
dir=$(mktemp -d "$PWD/build/temp.XXXXXX")
mkdir "$dir/classes"
if [ -n "${ECJ:-}" ]; then
 java -jar "$ECJ" -1.8 -proc:none -classpath "$jar" -d "$dir/classes" android/Main.java
else
 javac -source 8 -target 8 -classpath "$jar" -d "$dir/classes" android/Main.java
fi
"$tools/d8" --min-api 26 --lib "$jar" --output "$dir" "$dir"/classes/app/echoscribe/local/*.class
"$tools/aapt" package -f -M android/AndroidManifest.xml -S android/res -A docs -I "$jar" -F "$dir/raw.apk"
(cd "$dir" && zip -q raw.apk classes.dex)
"$tools/zipalign" -f 4 "$dir/raw.apk" "$dir/aligned.apk"
"$tools/apksigner" sign --ks "$KEYSTORE" --ks-pass env:KS_PASS --out build/EchoScribe.apk "$dir/aligned.apk"
"$tools/apksigner" verify --verbose build/EchoScribe.apk
