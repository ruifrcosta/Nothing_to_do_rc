# Segurança / Security

## Relatar uma falha / Reporting a vulnerability

Não abra um aviso público. Use o relato privado do GitHub: separador **Security**, **Report a vulnerability**, ou <https://github.com/ruifrcosta/FDEAI-Distribuition/security/advisories/new>. Indique a versão, o aparelho, os passos para reproduzir e o impacto. A resposta inicial é dada em até 7 dias.

Do not open a public issue. Use GitHub private reporting: **Security** tab, **Report a vulnerability**, or the address above. Include the version, the device, steps to reproduce and the impact. First answer within 7 days.

## O que as apps verificam / What the apps check

- Só descarregam actualizações dos lançamentos deste repositório (e, durante a transição, do repositório público anterior do projecto). / Updates are only downloaded from this repository's releases (and, during the transition, from the project's previous public repository).
- Só aceitam os ficheiros com os nomes oficiais: `fdaie-launcher.apk`, `fdaie-<app>.apk`, `fdaie-watch.apk` e, nas versões anteriores a 2027, os nomes indicados em [VERIFY.md](VERIFY.md#nomes). / Only files with the official names are accepted: the FDAIE names above and, in versions published before 2027, the earlier names listed in [VERIFY.md](VERIFY.md#en-names).
- Cada ficheiro só é instalado depois de o SHA-256 dos bytes descarregados coincidir com o publicado (`digest` do GitHub ou `SHA256SUMS`). / Each file is installed only after the SHA-256 of the downloaded bytes matches the published one.
- O Android pede sempre a confirmação da pessoa e recusa uma actualização assinada com outro certificado. / Android always asks for confirmation and refuses an update signed with a different certificate.

## Versões suportadas / Supported versions

Só a versão mais recente de cada produto recebe correcções. / Only the latest version of each product receives fixes.
