# Compatibilidade / Compatibility

O Android mínimo de cada versão está também no `manifest.json` do lançamento (campo `minSdk`).
The minimum Android of each version is also in the release's `manifest.json` (`minSdk` field).

## Telefones e tablets / Phones and tablets

| Aparelho / Device | Situação / Status |
|---|---|
| Android 8.0 (API 26) ou superior / or later | Suportado / Supported |
| Processadores / CPUs | armeabi-v7a e/and arm64-v8a |
| Samsung (One UI) | Suportado. Se o bloqueio não mudar de fundo, desligue o bloqueio dinâmico em Fundo e estilo / Supported |
| Huawei e Honor com EMUI ou HarmonyOS até 4 / up to 4 | As apps funcionam. Nos modelos chineses (AL00) a Huawei não deixa escolher outro ecrã inicial / Apps work. On Chinese models (AL00) Huawei does not allow another home screen |
| HarmonyOS NEXT (5 e seguintes / and later), aparelhos x86 / x86 devices | Não suportados / Not supported |

## Relógios / Watches

| Aparelho / Device | Situação / Status |
|---|---|
| Wear OS 3 ou superior / or later (Samsung Galaxy Watch 4 e seguintes, Google Pixel Watch, outros) | Suportado / Supported |

O relógio só se liga ao launcher FDAIE OS do telefone quando os dois estão assinados com o mesmo certificado.
The watch only connects to the FDAIE OS launcher on the phone when both are signed with the same certificate.

## Instalar por cima / Installing over an existing version

O Android só aceita uma versão nova por cima da instalada, mantendo os dados, quando:
Android only accepts a new version over the installed one, keeping the data, when:

1. o identificador Android é o mesmo / the Android application id is the same (`applicationId` no/in `manifest.json`);
2. o certificado de assinatura é o mesmo / the signing certificate is the same (`signerSha256`);
3. o versionCode é maior / the versionCode is higher.

Os identificadores Android de cada produto e os nomes dos ficheiros das versões anteriores a 2027 estão em [VERIFY.md](VERIFY.md#nomes). Os identificadores não mudam: um identificador novo obrigaria a desinstalar e apagaria os dados.
The Android application ids of each product and the file names of versions published before 2027 are listed in [VERIFY.md](VERIFY.md#en-names). The ids do not change: a new id would require uninstalling and would delete the data.
