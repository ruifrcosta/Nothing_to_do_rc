# Distribuição e actualizações

## Como chega ao telefone

| Canal | O que é | Actualizações |
|---|---|---|
| GitHub (lançamentos) | `nothing.apk` (launcher, etiqueta `v1.0.N`) e `nothing-<app>.apk` (apps, etiqueta `<app>-v<versão>`) | Dentro do NOTHING: aviso no ecrã inicial e NOTHING Store |
| NOTHING Store | Secção Apps NOTHING para o telefone, lida dos lançamentos do GitHub | A Store compara o versionCode instalado com o publicado |
| Lojas alternativas | APKPure, Uptodown, Huawei AppGallery, Samsung Galaxy Store | Pela loja |
| Play Store | Compilação `NOTHING_CANAL=play` (AAB) | Pela Play Store; o NOTHING não se actualiza sozinho |

Antes de entregar um APK ao instalador, o launcher e a Store calculam o SHA-256 durante a descarga e comparam com o resumo que o GitHub publica com cada ficheiro. Um ficheiro alterado ou incompleto não é instalado. Quando o Android não abre o ecrã de confirmação por si, aparece o botão Confirmar instalação.

## Assinatura própria (passo do responsável)

Hoje as versões são assinadas com a chave de depuração do Expo, que é pública. Isso tem três consequências: qualquer pessoa pode assinar um APK que o Android aceita como actualização do NOTHING; a Play Store e as lojas recusam APKs de depuração; e a verificação de programadores do Android exige a impressão digital SHA-256 de uma chave própria.

1. No computador, criar a chave (guardar o ficheiro e as palavras-passe num cofre, com cópia de segurança; sem a chave não há actualizações):
   ```
   keytool -genkeypair -v -keystore nothing-release.jks -alias nothing -keyalg RSA -keysize 4096 -validity 10000
   ```
2. Em GitHub, Settings, Secrets and variables, Actions, criar quatro segredos:
   - `NOTHING_KEYSTORE_BASE64`: o resultado de `base64 -w0 nothing-release.jks`
   - `NOTHING_KEYSTORE_PASSWORD`, `NOTHING_KEY_ALIAS` (nothing), `NOTHING_KEY_PASSWORD`
3. A compilação seguinte já sai assinada (plugins/withReleaseSigning.js) e gera também o `nothing.aab` para a Play Store.

A mudança de chave obriga a uma reinstalação única: o Android não aceita uma actualização assinada com outra chave. Antes, convém ligar a sincronização com o Neon (Definições, Conta) para não perder dados.

## Verificação de programadores do Android

A Google passa a exigir que as apps instaladas em telefones Android certificados (Android 8 ou superior) venham de programadores verificados, também fora da Play Store:

- 30 de Setembro de 2026: começa no Brasil, Indonésia, Singapura e Tailândia, nas lojas participantes (Play, Galaxy Store, Xiaomi GetApps, OPPO, vivo, HONOR, Transsion).
- 2027: alarga a todas as apps em telefones certificados, em todo o mundo.
- Sem registo, a instalação só funciona com um modo avançado (modo de programador, espera de 24 horas) ou por ADB.

Passo do responsável: criar conta na Android Developer Console (distribuição completa, 25 USD; sem custo para estudantes e amadores, com distribuição limitada) e registar os pacotes `com.osam.nothingapp` e `com.osam.nothing.<app>` com a impressão digital SHA-256 da chave própria.

Fontes: https://developer.android.com/developer-verification/guides/faq e https://developer.android.com/developer-verification/guides

## Lojas

Guia completo, com requisitos de cada loja, contas, custos e listas de verificação: docs/DISTRIBUICAO-LOJAS.md. iPhone: docs/IPHONE.md.

| Loja | Conta | Notas |
|---|---|---|
| APKPure | Conta de programador APKPure | Envio do APK assinado; aceita apps fora da Play Store |
| Uptodown | Conta de programador Uptodown | Envio do APK assinado |
| Huawei AppGallery | Conta de programador Huawei, com verificação de identidade | Útil para telefones Huawei com EMUI e HarmonyOS 4 fora da China. A AppGallery da China exige empresa chinesa e certificado de software |
| Samsung Galaxy Store | Conta Samsung Seller Portal | Revisão manual; participa na verificação de programadores |
| Play Store | Conta Play Console, 25 USD | Contas pessoais criadas depois de 13 de Novembro de 2023: teste fechado com pelo menos 12 testadores durante 14 dias seguidos antes da produção. Usar a compilação `NOTHING_CANAL=play` |
| F-Droid e IzzyOnDroid | Pedido de inclusão | Pouco provável: o IzzyOnDroid recusa apps feitas com IA generativa e reserva cerca de 30 MB por app; o F-Droid compila a partir do código e exige uma compilação sem serviços Google. Alternativa pronta: repositório F-Droid próprio (docs/DISTRIBUICAO-LOJAS.md) |
| Obtainium | Nenhuma | Instala e actualiza a partir dos lançamentos do GitHub; ligações em fastlane/obtainium/ligacoes.txt |

Fontes: https://support.google.com/googleplay/android-developer/answer/14151465 e https://izzyondroid.org/docs/general/AppInclusionPolicy/

### Play Store: o que muda na compilação `NOTHING_CANAL=play`

- Sem auto-actualização nem instalação de outras apps (permissões REQUEST_INSTALL_PACKAGES e REQUEST_DELETE_PACKAGES retiradas; plugins/withPlayPolicy.js). A NOTHING Store fica escondida.
- Declarações a preencher na Play Console: ecrã inicial (QUERY_ALL_PACKAGES é permitido a launchers), serviço de acessibilidade (controlo do telefone pelo FDAIE, com divulgação em destaque), Health Connect (lista de dados e política de privacidade), segurança de dados.

## Publicar uma app NOTHING

1. Subir a versão em `apps/<nome>/package.json` e ter `"publicar": true` no bloco `nothing`.
2. Ao entrar em `main`, o workflow Compilar apps NOTHING compila só as apps com versão sem lançamento e publica `nothing-<nome>.apk` com a etiqueta `<nome>-v<versão>`.
3. A NOTHING Store mostra a nova versão a quem tem a app instalada.

Para compilar à mão: Actions, Compilar apps NOTHING, Run workflow, com os nomes das apps.

## Ficha para as lojas

Gerada por `node scripts/lojas/gerar-metadados.mjs` a partir de `apps/*/package.json` e dos textos em `fastlane/textos/` (pt-PT e en-US). Launcher em `fastlane/metadata/android/`, cada app em `fastlane/apps/<app>/metadata/android/` (formato usado pela Play Store, F-Droid e IzzyOnDroid). Ao subir a versão de uma app, escrever as novidades em `fastlane/textos/<app>.json` e voltar a correr o gerador; o workflow Ficha das lojas confirma. Detalhes em docs/DISTRIBUICAO-LOJAS.md.
