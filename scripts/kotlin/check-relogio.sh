#!/usr/bin/env sh
# Compila e corre a verificação do Relógio do NOTHING sem Android (só JVM): próxima vez de cada alarme,
# repetição, hora de Verão, fusos, adiar, parar, volume gradual e temporizador.
# KOTLINC: caminho do compilador Kotlin (por defeito, kotlinc no PATH).
set -e
here="$(cd "$(dirname "$0")" && pwd)"
root="$(cd "$here/../.." && pwd)"
out="$(mktemp -d)"
"${KOTLINC:-kotlinc}" "$root/modules/ponto/android/src/main/java/expo/modules/ponto/relogio/AlarmMath.kt" "$here/RelogioCheck.kt" \
  -include-runtime -d "$out/check.jar" 2>&1 | grep -v '^warning' || true
java -Dfile.encoding=UTF-8 -Dstdout.encoding=UTF-8 -jar "$out/check.jar"
