#!/usr/bin/env bash
# FDAIE OS: compila os dois overlays RRO (SystemUI e framework) só com o Android SDK.
# Não precisa de árvore AOSP. Usado pelo workflow .github/workflows/os-overlay.yml
# e em qualquer máquina com ANDROID_HOME, build-tools e a plataforma instalados.
#
# Uso: os/overlay/build.sh [pasta de saída]   (por omissão os/overlay/out)
# Variáveis: FDAIE_BUILD_TOOLS (36.0.0), FDAIE_PLATFORM (36)
#
# Os APK saem assinados com uma chave de teste criada e apagada em cada execução.
# Servem para inspecção e para testes num aparelho com root ou ROM de teste.
# Numa ROM, o sistema de compilação do AOSP assina-os com as chaves da ROM.
set -euo pipefail

SDK="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}"
BT_VER="${FDAIE_BUILD_TOOLS:-36.0.0}"
API="${FDAIE_PLATFORM:-36}"
AQUI="$(cd "$(dirname "$0")" && pwd)"
OUT="${1:-$AQUI/out}"

if [ -z "$SDK" ]; then
  echo "Defina ANDROID_HOME com o caminho do Android SDK." >&2
  exit 1
fi

BT="$SDK/build-tools/$BT_VER"
JAR="$SDK/platforms/android-$API/android.jar"
for f in "$BT/aapt2" "$BT/zipalign" "$BT/apksigner" "$JAR"; do
  if [ ! -e "$f" ]; then
    echo "Falta $f. Instale com: sdkmanager \"build-tools;$BT_VER\" \"platforms;android-$API\"" >&2
    exit 1
  fi
done

mkdir -p "$OUT"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

# Chave de teste descartável: palavra-passe aleatória, só existe durante esta execução.
PASS="$(od -An -N16 -tx1 /dev/urandom | tr -d ' \n')"
KS="$TMP/teste.p12"
keytool -genkeypair -storetype PKCS12 -keystore "$KS" -storepass "$PASS" -keypass "$PASS" \
  -alias teste -keyalg RSA -keysize 2048 -validity 30 \
  -dname "CN=FDAIE OS teste, O=OSAM" -noprompt >/dev/null 2>&1

for nome in FDAIESystemUI FDAIEFramework; do
  dir="$AQUI/$nome"
  echo "== $nome"
  "$BT/aapt2" compile --dir "$dir/res" -o "$TMP/$nome-res.zip"
  "$BT/aapt2" link \
    -o "$TMP/$nome-sem-assinatura.apk" \
    -I "$JAR" \
    --manifest "$dir/AndroidManifest.xml" \
    --min-sdk-version 31 \
    --target-sdk-version "$API" \
    --version-code 1 \
    --version-name 0.1.0 \
    "$TMP/$nome-res.zip"
  "$BT/zipalign" -f -p 4 "$TMP/$nome-sem-assinatura.apk" "$TMP/$nome-alinhado.apk"
  "$BT/apksigner" sign --ks "$KS" --ks-pass "pass:$PASS" --key-pass "pass:$PASS" \
    --ks-key-alias teste --out "$OUT/$nome.apk" "$TMP/$nome-alinhado.apk"
  "$BT/apksigner" verify "$OUT/$nome.apk"
  # Confirma o alvo do overlay e lista os recursos que entraram no APK.
  "$BT/aapt2" dump xmltree --file AndroidManifest.xml "$OUT/$nome.apk" | grep -E 'targetPackage|package='
  "$BT/aapt2" dump resources "$OUT/$nome.apk" | grep -E '^\s+resource ' || true
done

echo "APK em $OUT"
