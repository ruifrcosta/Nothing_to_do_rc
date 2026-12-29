#!/usr/bin/env bash
# FDAIE OS: confirma que cada recurso dos overlays existe no APK alvo.
# Um RRO só altera recursos que já existem no alvo; um nome que não exista é ignorado
# em silêncio. Os nomes da SystemUI mudam entre versões de Android e fabricantes.
#
# Uso:
#   os/overlay/verificar-recursos.sh FDAIESystemUI caminho/para/SystemUI.apk
#   os/overlay/verificar-recursos.sh FDAIEFramework caminho/para/framework-res.apk
#
# Obter os APK alvo de um aparelho ligado por adb:
#   adb pull "$(adb shell pm path com.android.systemui | head -1 | cut -d: -f2)" SystemUI.apk
#   adb pull /system/framework/framework-res.apk
# Ou da árvore compilada: out/target/product/<aparelho>/system_ext/priv-app/SystemUI/SystemUI.apk
set -euo pipefail

nome="${1:?Indique FDAIESystemUI ou FDAIEFramework}"
alvo="${2:?Indique o APK alvo}"
SDK="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}"
AAPT2="${AAPT2:-$SDK/build-tools/${FDAIE_BUILD_TOOLS:-36.0.0}/aapt2}"
AQUI="$(cd "$(dirname "$0")" && pwd)"
res="$AQUI/$nome/res/values"

[ -x "$AAPT2" ] || { echo "aapt2 não encontrado em $AAPT2 (defina ANDROID_HOME ou AAPT2)" >&2; exit 1; }
[ -d "$res" ] || { echo "Pasta $res não existe" >&2; exit 1; }

despejo="$(mktemp)"
trap 'rm -f "$despejo"' EXIT
"$AAPT2" dump resources "$alvo" > "$despejo"

falta=0
# Extrai pares tipo/nome dos ficheiros de valores do overlay.
while read -r tipo nomerec; do
  if grep -qE "resource [^ ]+ ${tipo}/${nomerec}( |$)" "$despejo"; then
    echo "existe  ${tipo}/${nomerec}"
  else
    echo "FALTA   ${tipo}/${nomerec}"
    falta=$((falta + 1))
  fi
done < <(grep -hoE '<(color|dimen|bool|string|integer) name="[^"]+"' "$res"/*.xml \
          | sed -E 's/<([a-z]+) name="([^"]+)"/\1 \2/')

if [ "$falta" -gt 0 ]; then
  echo "$falta recurso(s) não existem no alvo: ajustar o overlay para esta versão." >&2
  exit 2
fi
echo "Todos os recursos existem no alvo."
