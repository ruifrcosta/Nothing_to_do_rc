#!/usr/bin/env sh
# Verifica os tipos de circle/CircleKeystoreModule.kt (cofre de chaves do círculo FDAIE) contra as classes do
# Android, sem o Gradle nem o SDK, só com membros públicos do SDK. ANDROID_JAR: um jar com as classes do Android,
# por exemplo o android-all do Robolectric (org.robolectric:android-all, Maven Central) ou
# platforms/android-36/android.jar do SDK. KOTLINC: caminho do compilador Kotlin (por defeito, kotlinc no PATH).
set -e
here="$(cd "$(dirname "$0")" && pwd)"
root="$(cd "$here/../.." && pwd)"
src="$root/modules/ponto/android/src/main/java/expo/modules/ponto"
: "${ANDROID_JAR:?Indique ANDROID_JAR}"
out="$(mktemp -d)"
"${KOTLINC:-kotlinc}" -cp "$ANDROID_JAR" "$src"/circle/*.kt "$here"/stubs-circle/*.kt -d "$out/classes" 2>&1 | grep -v '^warning' || true
test -f "$out/classes/expo/modules/ponto/circle/CircleKeystore.class" && echo "Cofre do círculo: tipos verificados contra o Android."
