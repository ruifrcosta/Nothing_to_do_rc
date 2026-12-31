#!/usr/bin/env sh
# Verificação do fundo animado do FDAIE (modules/ponto/.../fundoanimado):
# 1. lógica pura (cores, parâmetros, ondas, partículas, respiração, fluxo, ritmo, grelha) na JVM, sem Android;
# 2. com ANDROID_JAR (android-all do Robolectric ou android.jar do SDK), os tipos do motor, do serviço e da vista
#    contra as classes do Android, com substitutos mínimos do Expo (stubs-fundo).
# KOTLINC: caminho do compilador Kotlin (por defeito, kotlinc no PATH).
set -e
here="$(cd "$(dirname "$0")" && pwd)"
root="$(cd "$here/../.." && pwd)"
src="$root/modules/ponto/android/src/main/java/expo/modules/ponto/fundoanimado"
out="$(mktemp -d)"
"${KOTLINC:-kotlinc}" "$src/Cena.kt" "$here/FundoAnimadoCheck.kt" -include-runtime -d "$out/check.jar" 2>&1 | grep -v '^warning' || true
java -Dfile.encoding=UTF-8 -Dstdout.encoding=UTF-8 -jar "$out/check.jar"
if [ -n "$ANDROID_JAR" ]; then
  "${KOTLINC:-kotlinc}" -cp "$ANDROID_JAR" "$src"/*.kt "$here"/stubs-fundo/*.kt -d "$out/classes" 2>&1 | grep -v '^warning' || true
  test -f "$out/classes/expo/modules/ponto/fundoanimado/FundoAnimadoService.class" && echo "Fundo animado: tipos verificados contra o Android."
fi
