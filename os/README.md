# os: base do FDAIE OS

Esta pasta contém as peças do FDAIE OS que já se podem preparar hoje, sem uma árvore AOSP. O plano completo, as fontes e as decisões estão em [docs/os/FDAIE-OS.md](../docs/os/FDAIE-OS.md).

## O que funciona sem árvore AOSP

| Peça | Onde | Como compilar |
|---|---|---|
| Overlay da SystemUI | `overlay/FDAIESystemUI` | `ANDROID_HOME=... os/overlay/build.sh` |
| Overlay do framework | `overlay/FDAIEFramework` | o mesmo comando |
| Verificação dos nomes de recursos | `overlay/verificar-recursos.sh` | `os/overlay/verificar-recursos.sh FDAIESystemUI SystemUI.apk` |
| Compilação automática | `.github/workflows/os-overlay.yml` | corre em cada alteração em `os/overlay/**` e à mão em Actions; os APK ficam como artefacto `fdaie-os-overlays` |

Requisitos locais: Android SDK com `build-tools;36.0.0` e `platforms;android-36` (instalar com `sdkmanager`), e Java 17 para o `keytool`.

Os APK saem assinados com uma chave de teste criada e apagada em cada execução. Não são para distribuição.

## Aviso: onde os overlays têm efeito

Um overlay que altera a SystemUI ou o framework só tem efeito quando está instalado como overlay de sistema:

- numa ROM própria (LineageOS ou AOSP com `os/product/fdaie.mk`), na partição product;
- num aparelho com root, como módulo que o coloca em `/product/overlay`.

Num Samsung ou Huawei de origem, instalar estes APK não muda nada. Quando o alvo não declara recursos sobrepostos (`overlayable`), o overlay tem de estar pré-instalado no sistema ou assinado com a mesma chave que o alvo, e só quem tem a permissão `CHANGE_OVERLAY_PACKAGES` o pode activar ([source.android.com, RRO](https://source.android.com/docs/core/runtime/rros), consultado a 29/12/2026).

Para testar num aparelho com root ou numa ROM de teste:

```
adb install FDAIESystemUI.apk        # só fica activo se o sistema o aceitar
adb shell cmd overlay list | grep fdaie
adb shell cmd overlay enable com.osam.fdaie.overlay.systemui
```

## O que precisa de uma árvore AOSP ou LineageOS completa

Estes ficheiros só são lidos pelo sistema de compilação do Android (Soong e Make). Fora de uma árvore não fazem nada.

| Ficheiro | Função |
|---|---|
| `overlay/FDAIESystemUI/Android.bp`, `overlay/FDAIEFramework/Android.bp` | módulos `runtime_resource_overlay` para a partição product |
| `overlay/config/fdaie.xml`, `overlay/config/config.xml` | overlays activos e mutáveis desde o primeiro arranque |
| `product/Android.bp` | o launcher NOTHING como app privilegiada (`android_app_import`, `presigned`, `privileged`) e as listas de permissões |
| `product/privapp-permissions-fdaie.xml` | permissões privilegiadas do NOTHING (widgets, overlays, definições seguras, barra de estado) |
| `product/default-permissions-fdaie.xml` | notificações, actividade física e localização aproximada concedidas no primeiro arranque, retiráveis pelo utilizador |
| `product/fdaie.mk` | junta tudo ao produto do aparelho |
| `product/obter-apk.sh` | descarrega o `nothing.apk` publicado para `product/prebuilt/` |
| `local_manifests/fdaie.xml` | traz este repositório para `vendor/fdaie` numa árvore LineageOS |

Requisitos da árvore: Linux de 64 bits, pelo menos 400 GB livres e 64 GB de RAM ([source.android.com, requisitos](https://source.android.com/docs/setup/start/requirements), consultado a 29/12/2026). Os executores alojados do GitHub (14 GB de disco) não chegam; ver o plano.

## Compilar uma ROM de teste (Fase 1)

1. Preparar a árvore LineageOS do aparelho de teste segundo a wiki do aparelho (por exemplo `wiki.lineageos.org/devices/akita/build` para o Pixel 8a).
2. Copiar `local_manifests/fdaie.xml` para `.repo/local_manifests/` e correr `repo sync`.
3. Acrescentar ao makefile do aparelho: `$(call inherit-product-if-exists, vendor/fdaie/os/product/fdaie.mk)`.
4. Correr `vendor/fdaie/os/product/obter-apk.sh`.
5. Compilar (`brunch <aparelho>`) e instalar segundo a wiki.
6. No aparelho: confirmar `adb shell cmd overlay list`, `adb shell dumpsys package com.osam.nothingapp | grep -A3 privileged` e que o botão de início abre o NOTHING.

Antes de cada versão de Android, correr `overlay/verificar-recursos.sh` contra a SystemUI e o framework dessa versão: um nome de recurso que não exista é ignorado em silêncio.
