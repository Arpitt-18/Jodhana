#!/usr/bin/env bash
# Build the LAN APK without Gradle: aapt2 -> javac -> d8 -> zipalign -> apksigner.
#
# Needs: JDK 17, Android SDK build-tools 34 + platform android-34.
#   export JAVA_HOME=/path/to/jdk
#   export ANDROID_HOME=/path/to/android-sdk
#   ./android/build-apk.sh
set -euo pipefail

# javac, keytool, d8 and apksigner all want java on PATH
if [ -n "${JAVA_HOME:-}" ]; then export PATH="$JAVA_HOME/bin:$PATH"; fi

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP="$ROOT"
PROJECT="$(cd "$APP/.." && pwd)"
OUT="$APP/build"
DIST="$PROJECT/Jodhana.apk"

: "${ANDROID_HOME:?set ANDROID_HOME to your Android SDK}"
BUILD_TOOLS="$ANDROID_HOME/build-tools/34.0.0"
ANDROID_JAR="$ANDROID_HOME/platforms/android-34/android.jar"

if [ ! -f "$PROJECT/build/index.html" ]; then
  echo "build/ not found - run 'npm run build' in the project root first" >&2
  exit 1
fi

rm -rf "$OUT"
mkdir -p "$OUT/assets/www" "$OUT/gen" "$OUT/classes" "$OUT/dex"

# 1. the built site goes inside the APK as assets/www
cp -r "$PROJECT/build/." "$OUT/assets/www/"

# 2. resources + manifest -> a resource-only APK
"$BUILD_TOOLS/aapt2" compile --dir "$APP/res" -o "$OUT/res.zip"
"$BUILD_TOOLS/aapt2" link \
  -o "$OUT/base.apk" \
  -I "$ANDROID_JAR" \
  --manifest "$APP/AndroidManifest.xml" \
  "$OUT/res.zip" \
  -A "$OUT/assets" \
  --java "$OUT/gen" \
  --min-sdk-version 24 \
  --target-sdk-version 34

# 3. java -> class files
find "$APP/src" -name '*.java' > "$OUT/sources.txt"
find "$OUT/gen" -name '*.java' >> "$OUT/sources.txt"
"${JAVA_HOME:-/usr/lib/jvm/default-java}/bin/javac" \
  -source 8 -target 8 -nowarn -Xlint:-options \
  -classpath "$ANDROID_JAR" \
  -d "$OUT/classes" \
  @"$OUT/sources.txt"

# 4. class files -> dex
find "$OUT/classes" -name '*.class' > "$OUT/classes.txt"
"$BUILD_TOOLS/d8" \
  -JXmx768m \
  --lib "$ANDROID_JAR" \
  --min-api 24 \
  --output "$OUT/dex" \
  @"$OUT/classes.txt"

# 5. drop classes.dex into the apk
(cd "$OUT/dex" && zip -q -u "$OUT/base.apk" classes.dex)

# 6. align + sign (debug key, generated once)
KEYSTORE="$APP/debug.keystore"
if [ ! -f "$KEYSTORE" ]; then
  "${JAVA_HOME:-/usr/lib/jvm/default-java}/bin/keytool" -genkeypair \
    -keystore "$KEYSTORE" -alias jodhana -keyalg RSA -keysize 2048 \
    -validity 10000 -storepass jodhana -keypass jodhana \
    -dname "CN=Jodhana LAN, O=Aankhe, C=IN" >/dev/null 2>&1
fi
"$BUILD_TOOLS/zipalign" -f 4 "$OUT/base.apk" "$OUT/aligned.apk"
"$BUILD_TOOLS/apksigner" sign \
  --ks "$KEYSTORE" --ks-pass pass:jodhana --key-pass pass:jodhana \
  --out "$DIST" "$OUT/aligned.apk"
"$BUILD_TOOLS/apksigner" verify "$DIST"

echo "APK: $DIST ($(du -h "$DIST" | cut -f1))"
