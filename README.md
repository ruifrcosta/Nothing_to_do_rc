# FDAIE Distribution

Versões oficiais do FDAIE OS para Android: o ecrã inicial NOTHING (launcher), as 27 apps NOTHING autónomas e o NOTHING Watch. Este repositório só tem ficheiros para instalar e verificar. O código-fonte não está aqui.

[English below](#english)

## O que há aqui

| Onde | O quê |
|---|---|
| [Releases](https://github.com/ruifrcosta/FDEAI-Distribuition/releases) | Os APKs assinados, um lançamento por versão |
| `SHA256SUMS` em cada lançamento | O SHA-256 de cada APK, no formato do `sha256sum` |
| `manifest.json` em cada lançamento | Produto, versão, versionCode, identificador Android, certificado de assinatura, Android mínimo |
| [versoes.json](versoes.json) | A última versão publicada de cada produto |
| [COMPATIBILITY.md](COMPATIBILITY.md) | Aparelhos e versões do Android suportados |
| [SECURITY.md](SECURITY.md) | Como relatar uma falha de segurança |

| Produto | Ficheiro | Etiqueta |
|---|---|---|
| Launcher | `nothing.apk` | `v<versão>`, por exemplo `v1.1.3` |
| App autónoma | `nothing-<app>.apk` | `<app>-v<versão>`, por exemplo `notas-v1.2.0` |
| Relógio (Wear OS) | `nothing-watch.apk` | `watch-v<versão>` |

## Instalar

1. No telefone, abra o lançamento mais recente e descarregue o APK. Ligação directa para o launcher: <https://github.com/ruifrcosta/FDEAI-Distribuition/releases/latest/download/nothing.apk>.
2. Abra o ficheiro. Na primeira vez, o Android pede autorização para instalar apps desconhecidas: permita e volte a tocar no ficheiro.
3. Se o Play Protect avisar, toque em Mais detalhes e Instalar mesmo assim. O aviso aparece porque a app não vem da Play Store.
4. Abra o NOTHING e escolha-o como ecrã inicial quando a app pedir.

Instale só ficheiros descarregados desta página. Não instale APKs do FDAIE recebidos de outras pessoas ou de outros sites.

## Actualizar

Depois de instalado, o launcher avisa no ecrã inicial quando há versão nova, e a NOTHING Store mostra as versões novas das apps. Antes de instalar, o telefone confirma o SHA-256 do ficheiro e o Android pede sempre a sua confirmação.

Instalar uma versão nova por cima da actual mantém os dados quando as duas têm o mesmo identificador Android e o mesmo certificado de assinatura. Se o Android disser que o pacote entra em conflito com o instalado, o certificado é diferente: não desinstale sem antes guardar uma cópia (Definições, Cópia de segurança, Criar cópia agora, e tocar na cópia para a guardar numa pasta). Depois de reinstalar, use Importar cópia de um ficheiro.

Quem tem o launcher 1.0.53 ou anterior instala uma vez, à mão, a versão 1.1 ou seguinte: as versões antigas procuram actualizações noutro repositório.

## Verificar um ficheiro

No computador, na pasta com os ficheiros descarregados:

```sh
# 1. O SHA-256 coincide com o publicado
sha256sum -c SHA256SUMS --ignore-missing

# 2. Assinatura e certificado (Android SDK, build-tools)
apksigner verify --verbose --print-certs nothing.apk
```

O certificado (linha `Signer #1 certificate SHA-256 digest`) tem de ser igual ao campo `signerSha256` do `manifest.json` do lançamento e ao indicado nas notas.

**Assinatura actual.** As versões publicadas até agora estão assinadas com uma chave de depuração pública (certificado SHA-256 `fac61745dc0903786fb9ede62a962b399f7348f0bb6f899b8332667591033b9c`, `CN=Android Debug`). As notas desses lançamentos começam por "Compilação de teste". Quando houver uma chave própria, o certificado novo será indicado aqui e nas notas, e a mudança obriga a uma reinstalação única.

## Licença

Os ficheiros estão sob a licença MIT ([LICENSE](LICENSE)). Os componentes de terceiros incluídos nos APKs e as respectivas licenças estão em [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) e na pasta [licencas](licencas).

---

## English

Official FDAIE OS releases for Android: the NOTHING home screen (launcher), the 27 standalone NOTHING apps and NOTHING Watch. This repository only holds files to install and verify. The source code is not here.

### Contents

- [Releases](https://github.com/ruifrcosta/FDEAI-Distribuition/releases): signed APKs, one release per version, each with `SHA256SUMS` and `manifest.json` (product, version, versionCode, Android application id, signing certificate, minimum Android).
- [versoes.json](versoes.json): the latest published version of each product.
- [COMPATIBILITY.md](COMPATIBILITY.md): supported devices and Android versions.
- [SECURITY.md](SECURITY.md): how to report a security problem.

Files and tags: launcher `nothing.apk`, tag `v<version>`; standalone app `nothing-<app>.apk`, tag `<app>-v<version>`; watch `nothing-watch.apk`, tag `watch-v<version>`.

### Install

1. On the phone, open the latest release and download the APK. Direct link to the launcher: <https://github.com/ruifrcosta/FDEAI-Distribuition/releases/latest/download/nothing.apk>.
2. Open the file. The first time, Android asks for permission to install unknown apps: allow it and tap the file again.
3. If Play Protect warns you, tap More details and Install anyway. The warning appears because the app does not come from the Play Store.
4. Open NOTHING and choose it as the home screen when asked.

Only install files downloaded from this page.

### Update

Once installed, the launcher shows a notice on the home screen when a new version is available, and the NOTHING Store shows new app versions. Before installing, the phone checks the file's SHA-256 and Android always asks for your confirmation.

Installing a new version over the current one keeps your data when both have the same Android application id and the same signing certificate. If Android reports a conflict with the installed package, the certificate is different: do not uninstall before saving a copy (Settings, Backup, Create a copy now, then tap the copy to save it to a folder). After reinstalling, use Import a copy from a file.

Launcher 1.0.53 and earlier look for updates in another repository: install version 1.1 or later once, by hand.

### Verify a file

```sh
sha256sum -c SHA256SUMS --ignore-missing
apksigner verify --verbose --print-certs nothing.apk
```

The certificate (`Signer #1 certificate SHA-256 digest`) must match `signerSha256` in the release's `manifest.json` and the release notes.

**Current signature.** Releases published so far are signed with a public debug key (certificate SHA-256 `fac61745dc0903786fb9ede62a962b399f7348f0bb6f899b8332667591033b9c`, `CN=Android Debug`); their notes start with "Test build". When a release key exists, its certificate will be listed here and in the notes, and the change requires a one-time reinstall.

### Licence

MIT ([LICENSE](LICENSE)). Third-party components included in the APKs and their licences: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) and the [licencas](licencas) folder.
