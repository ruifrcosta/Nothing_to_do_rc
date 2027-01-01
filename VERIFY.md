# Verificar os ficheiros / Verify the files

Português primeiro. [English below](#english).

Esta página é para quem quer confirmar, num computador, que um APK do FDAIE OS é o oficial. Para instalar basta o [README](README.md).

<a name="nomes"></a>

## Ficheiros de cada lançamento

Cada lançamento traz o APK, o `SHA256SUMS` (o SHA-256 de cada ficheiro, no formato do `sha256sum`) e o `manifest.json` (produto, versão, versionCode, identificador Android, certificado de assinatura e Android mínimo). O [versoes.json](versoes.json) indica a última versão publicada de cada produto.

| Produto | Ficheiro | Etiqueta | Nome nas versões anteriores a 2027 |
|---|---|---|---|
| Launcher | `fdaie-launcher.apk` | `v<versão>`, por exemplo `v1.1.3` | `nothing.apk` (até à versão 1.0.53) |
| App autónoma | `fdaie-<app>.apk` | `<app>-v<versão>`, por exemplo `notas-v1.2.0` | `nothing-<app>.apk` |
| Relógio (Wear OS) | `fdaie-watch.apk` | `watch-v<versão>` | `nothing-watch.apk` |

O launcher e a Loja FDAIE reconhecem os dois nomes.

## Verificar no computador

Na pasta com os ficheiros descarregados:

```sh
# 1. O SHA-256 coincide com o publicado
sha256sum -c SHA256SUMS --ignore-missing

# 2. Assinatura e certificado (Android SDK, build-tools)
apksigner verify --verbose --print-certs fdaie-launcher.apk
```

O certificado (linha `Signer #1 certificate SHA-256 digest`) tem de ser igual ao campo `signerSha256` do `manifest.json` do lançamento e ao indicado nas notas.

No telefone, o launcher e a Loja FDAIE confirmam o SHA-256 de cada ficheiro antes de o entregar ao instalador, e o Android recusa uma actualização assinada com outro certificado.

## Assinatura actual

As versões publicadas até agora estão assinadas com uma chave de depuração pública (certificado SHA-256 `fac61745dc0903786fb9ede62a962b399f7348f0bb6f899b8332667591033b9c`, `CN=Android Debug`). As notas desses lançamentos começam por "Compilação de teste". Quando houver uma chave própria, o certificado novo será indicado aqui e nas notas, e a mudança obriga a uma reinstalação única.

<a name="actualizar"></a>

## Actualizar sem perder dados

Instalar uma versão nova por cima da actual mantém os dados quando as duas têm o mesmo identificador Android e o mesmo certificado de assinatura.

Se o Android disser que o pacote entra em conflito com o instalado, o certificado é diferente. Não desinstale sem antes guardar uma cópia: Definições, Cópia de segurança, Criar cópia agora, e toque na cópia para a guardar numa pasta. Depois de reinstalar, use Importar cópia de um ficheiro.

**Launcher 1.0.53 ou anterior.** Estas versões procuram actualizações no repositório anterior, `ruifrcosta/FDEAI-Distribuition`. As versões 1.1 e seguintes ficam em `ruifrcosta/FDAIE-Distribution`, à medida que forem publicadas: instale uma delas uma vez, à mão, por cima da actual. A partir daí, as actualizações voltam a chegar dentro da app.

## Identificadores Android

Os identificadores Android (`com.osam.nothingapp` no launcher e no relógio, `com.osam.nothing.<app>` nas apps) vêm do nome anterior do projecto e mantêm-se para que as actualizações continuem a instalar por cima, sem perder dados.

---

<a name="english"></a>

<a name="en-names"></a>

## Files in each release

This page is for anyone who wants to confirm, on a computer, that an FDAIE OS APK is the official one. To install, the [README](README.md) is all you need.

Each release carries the APK, `SHA256SUMS` (the SHA-256 of each file, in `sha256sum` format) and `manifest.json` (product, version, versionCode, Android application id, signing certificate and minimum Android). [versoes.json](versoes.json) lists the latest published version of each product.

| Product | File | Tag | Name in versions before 2027 |
|---|---|---|---|
| Launcher | `fdaie-launcher.apk` | `v<version>`, for example `v1.1.3` | `nothing.apk` (up to version 1.0.53) |
| Standalone app | `fdaie-<app>.apk` | `<app>-v<version>`, for example `notas-v1.2.0` | `nothing-<app>.apk` |
| Watch (Wear OS) | `fdaie-watch.apk` | `watch-v<version>` | `nothing-watch.apk` |

The launcher and Loja FDAIE recognise both names.

## Verify on a computer

In the folder with the downloaded files:

```sh
# 1. The SHA-256 matches the published one
sha256sum -c SHA256SUMS --ignore-missing

# 2. Signature and certificate (Android SDK, build-tools)
apksigner verify --verbose --print-certs fdaie-launcher.apk
```

The certificate (`Signer #1 certificate SHA-256 digest`) must match `signerSha256` in the release's `manifest.json` and the release notes.

On the phone, the launcher and Loja FDAIE check each file's SHA-256 before handing it to the installer, and Android refuses an update signed with a different certificate.

## Current signature

Releases published so far are signed with a public debug key (certificate SHA-256 `fac61745dc0903786fb9ede62a962b399f7348f0bb6f899b8332667591033b9c`, `CN=Android Debug`); their notes start with "Compilação de teste" (test build). When a release key exists, its certificate will be listed here and in the notes, and the change requires a one-time reinstall.

<a name="en-update"></a>

## Update without losing data

Installing a new version over the current one keeps your data when both have the same Android application id and the same signing certificate.

If Android reports a conflict with the installed package, the certificate is different. Do not uninstall before saving a copy: Settings, Backup, Create a copy now, then tap the copy to save it to a folder. After reinstalling, use Import a copy from a file.

**Launcher 1.0.53 or earlier.** These versions look for updates in the previous repository, `ruifrcosta/FDEAI-Distribuition`. Versions 1.1 and later are in `ruifrcosta/FDAIE-Distribution` as they are published: install one of them once, by hand, over the current one. From then on, updates arrive in the app again.

## Android application ids

The Android application ids (`com.osam.nothingapp` for the launcher and the watch, `com.osam.nothing.<app>` for the apps) come from the project's earlier name and are kept so that updates keep installing over the current version without losing data.
