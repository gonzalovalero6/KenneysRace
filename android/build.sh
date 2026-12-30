#!/usr/bin/env bash
# Genera dist/mini-carrera.apk. En Ubuntu necesita:
#   apt-get install aapt apksigner zipalign dalvik-exchange libandroid-23-java openjdk-21-jdk-headless
set -euo pipefail
cd "$(dirname "$0")"
JAR=/usr/lib/android-sdk/platforms/android-23/android.jar
rm -rf out && mkdir -p out/classes out/assets
cp ../dist/index.html ../LICENSE out/assets/
javac -nowarn -source 8 -target 8 -bootclasspath $JAR -d out/classes java/com/minicarrera/*.java
dalvik-exchange --dex --min-sdk-version=24 --output=out/classes.dex out/classes
aapt package -f -M AndroidManifest.xml -S res -A out/assets -I $JAR -F out/raw.apk
(cd out && aapt add raw.apk classes.dex)
zipalign -f 4 out/raw.apk out/aligned.apk
# La misma clave firma todas las versiones; si se pierde, hay que desinstalar para actualizar.
[ -f key.jks ] || keytool -genkeypair -keystore key.jks -storepass minicarrera -keypass minicarrera \
  -alias game -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Mini Carrera"
apksigner sign --ks key.jks --ks-pass pass:minicarrera --out ../dist/mini-carrera.apk out/aligned.apk
apksigner verify --verbose ../dist/mini-carrera.apk | head -5
