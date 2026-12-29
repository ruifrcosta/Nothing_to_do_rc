#!/usr/bin/env sh
# Compila e corre a verificação do teclado do NOTHING sem Android (só JVM): disposições, toque,
# regras de maiúsculas, lista de palavras, sugestões, correcção e aprendizagem.
# KOTLINC: caminho do compilador Kotlin (por defeito, kotlinc no PATH).
set -e
here="$(cd "$(dirname "$0")" && pwd)"
root="$(cd "$here/../.." && pwd)"
src="$root/modules/ponto/android/src/main/java/expo/modules/ponto/keyboard"
out="$(mktemp -d)"
"${KOTLINC:-kotlinc}" "$src/Editor.kt" "$src/Layouts.kt" "$src/TextRules.kt" "$src/Dictionary.kt" "$src/UserWords.kt" "$src/Suggest.kt" \
  "$src/Emoji.kt" "$src/Glide.kt" "$src/Phrases.kt" "$src/Punct.kt" "$here/KeyboardCheck.kt" -include-runtime -d "$out/check.jar" 2>&1 | grep -v '^warning' || true
java -Dfile.encoding=UTF-8 -Dstdout.encoding=UTF-8 -jar "$out/check.jar" "$root/modules/ponto/android/src/main/assets/teclado/pt.txt"
