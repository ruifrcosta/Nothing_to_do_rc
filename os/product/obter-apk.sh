#!/usr/bin/env bash
# FDAIE OS: descarrega o nothing.apk da última versão publicada no GitHub para
# os/product/prebuilt/nothing.apk, onde o módulo FDAIENothing (Android.bp) o espera.
# Correr antes de compilar a ROM. O APK não entra no Git.
set -euo pipefail
AQUI="$(cd "$(dirname "$0")" && pwd)"
URL="${NOTHING_APK_URL:-https://github.com/ruifrcosta/Nothing_to_do_rc/releases/latest/download/nothing.apk}"
mkdir -p "$AQUI/prebuilt"
curl -fL --retry 3 -o "$AQUI/prebuilt/nothing.apk" "$URL"
sha256sum "$AQUI/prebuilt/nothing.apk"
echo "Guardado em $AQUI/prebuilt/nothing.apk"
