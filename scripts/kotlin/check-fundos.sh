#!/usr/bin/env sh
# Verifica os tipos dos fundos gerados (Fundos.kt: linhas, arcos, polígonos, matrizes, grelhas) contra as classes
# do Android, sem o Gradle nem o SDK. ANDROID_JAR: um jar com as classes do Android (android-all do Robolectric ou
# platforms/android-36/android.jar). KOTLINC: caminho do compilador Kotlin (por defeito, kotlinc no PATH).
set -e
here="$(cd "$(dirname "$0")" && pwd)"
root="$(cd "$here/../.." && pwd)"
src="$root/modules/ponto/android/src/main/java/expo/modules/ponto"
: "${ANDROID_JAR:?Indique ANDROID_JAR}"
out="$(mktemp -d)"
"${KOTLINC:-kotlinc}" -cp "$ANDROID_JAR" "$src/Fundos.kt" "$src/SystemTheme.kt" "$here"/stubs-fundos/*.kt -d "$out/classes" 2>&1 | grep -v '^warning' || true
test -f "$out/classes/expo/modules/ponto/Fundos.class" && echo "Fundos gerados: tipos verificados contra o Android."
