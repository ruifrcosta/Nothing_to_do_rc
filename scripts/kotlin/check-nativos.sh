#!/usr/bin/env sh
# Compila e corre a verificação das partes puras dos Ficheiros e do PDF nativo do NOTHING sem Android (só JVM).
# KOTLINC: caminho do compilador Kotlin (por defeito, kotlinc no PATH).
set -e
here="$(cd "$(dirname "$0")" && pwd)"
root="$(cd "$here/../.." && pwd)"
src="$root/modules/ponto/android/src/main/java/expo/modules/ponto"
out="$(mktemp -d)"
"${KOTLINC:-kotlinc}" "$src/ficheiros/FileRules.kt" "$src/pdfnativo/PdfMath.kt" "$here/NativosCheck.kt" \
  -include-runtime -d "$out/check.jar" 2>&1 | grep -v '^warning' || true
java -Dfile.encoding=UTF-8 -Dstdout.encoding=UTF-8 -jar "$out/check.jar"
