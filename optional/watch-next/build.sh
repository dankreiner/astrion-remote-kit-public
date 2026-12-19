#!/bin/bash
# Builds build/watchnext.apk. Set these first:
#   JAVA_HOME      a JDK 17
#   ANDROID_HOME   an Android SDK with build-tools 34.0.0 and platform android-34
# The signing key is made on your computer the first time and stays in this folder. Keep it: updates need the same key.
set -e
cd "$(dirname "$0")"
: "${JAVA_HOME:?Set JAVA_HOME}" "${ANDROID_HOME:?Set ANDROID_HOME}"
native() { if command -v cygpath >/dev/null; then cygpath -m "$1"; else echo "$1"; fi; }
BT="$(native "$ANDROID_HOME")/build-tools/34.0.0"; JAR="$(native "$ANDROID_HOME")/platforms/android-34/android.jar"; J="$(native "$JAVA_HOME")/bin"
PY=$(command -v python3 || command -v python)
rm -rf build; mkdir -p build/classes
"$BT/aapt2" link -o build/base.apk --manifest AndroidManifest.xml -I "$JAR"
"$J/javac" -nowarn -source 8 -target 8 -bootclasspath "$JAR" -d build/classes src/local/astrion/watchnext/*.java
"$J/java" -cp "$BT/lib/d8.jar" com.android.tools.r8.D8 --release --min-api 28 --lib "$JAR" --output build build/classes/local/astrion/watchnext/*.class
"$PY" -c "import zipfile;z=zipfile.ZipFile('build/base.apk','a',zipfile.ZIP_DEFLATED);z.write('build/classes.dex','classes.dex')"
"$BT/zipalign" -f 4 build/base.apk build/aligned.apk
[ -f signing.keystore ] || "$J/keytool" -genkeypair -keystore signing.keystore -storepass android -keypass android -alias kit -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Astrion Kit"
"$J/java" -jar "$BT/lib/apksigner.jar" sign --ks signing.keystore --ks-pass pass:android --out build/watchnext.apk build/aligned.apk
"$J/java" -jar "$BT/lib/apksigner.jar" verify build/watchnext.apk && echo "Built build/watchnext.apk"
