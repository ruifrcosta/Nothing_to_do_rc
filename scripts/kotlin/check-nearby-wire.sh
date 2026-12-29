#!/usr/bin/env sh
# Compila e corre a verificação do protocolo do Perto de mim sem serviços Google (só JVM, sem Android).
# KOTLINC: caminho do compilador Kotlin (por defeito, kotlinc no PATH).
set -e
here="$(cd "$(dirname "$0")" && pwd)"
root="$(cd "$here/../.." && pwd)"
out="$(mktemp -d)"
"${KOTLINC:-kotlinc}" "$root/modules/ponto/android/src/main/java/expo/modules/ponto/NearbyWire.kt" "$here/NearbyWireCheck.kt" -include-runtime -d "$out/check.jar" 2>&1 | grep -v '^warning' || true
java -jar "$out/check.jar"
