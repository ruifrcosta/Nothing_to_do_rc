# Distribuição nas lojas Android alternativas

Data: 29/12/2026. Complementa docs/DISTRIBUICAO.md (lançamentos do GitHub, NOTHING Store, Play Store). Regras de cada loja confirmadas nos sites oficiais nas datas indicadas nas fontes; as lojas mudam regras sem aviso, por isso convém reconfirmar antes de cada primeiro envio.

## Resumo

| Canal | Estado | Conta e custo | O que falta do responsável |
|---|---|---|---|
| Lançamentos do GitHub | A funcionar | Nenhuma | Criar a chave de assinatura própria (secção Assinatura) |
| Obtainium | Pronto | Nenhuma | Nada; partilhar as ligações de fastlane/obtainium/ligacoes.txt |
| Repositório F-Droid próprio | Pronto, desligado | Nenhuma | Criar a chave do índice e três segredos; correr o workflow uma vez; testar no telefone |
| APKPure | Ficha pronta | Conta de programador gratuita | Criar a conta e enviar os APK assinados |
| Uptodown | Ficha pronta | Conta de programador, sem custo indicado | Criar a conta e enviar os APK |
| Huawei AppGallery (fora da China) | Ficha pronta | Conta gratuita com verificação de identidade | Criar a conta, verificar a identidade, enviar os APK |
| Aptoide | Ficha pronta | Aptoide Connect, 69 USD por ano | Decidir se compensa; criar conta e assinatura |
| Samsung Galaxy Store | Ficha pronta | Gratuita, exige estatuto de vendedor comercial | Na prática exige empresa com D-U-N-S; decidir se a OSAM é a titular |
| Xiaomi GetApps, OPPO, vivo, HONOR, Transsion | Não recomendado agora | Contas próprias, verificação de programadores Google | Nada por agora |
| IzzyOnDroid | Não viável hoje | Pedido de inclusão gratuito | Ver motivos na secção própria |
| F-Droid (repositório principal) | Não viável hoje | Pedido de inclusão gratuito | Ver motivos na secção própria |
| Amazon Appstore | Encerrada para Android | Não aplicável | Nada |
| Verificação de programadores do Android | Obrigatória em 2027 em todo o mundo | Android Developer Console, 25 USD | Criar conta, verificar identidade, registar os 26 pacotes |

## O que está preparado no repositório

| Ficheiro | Para quê |
|---|---|
| `fastlane/textos/<app>.json` e `launcher.json` | Fonte dos textos das lojas, em pt-PT e en-US: descrição curta, completa, categorias e novidades por versão. É o único ficheiro a editar à mão |
| `scripts/lojas/gerar-metadados.mjs` | Gera a ficha das lojas a partir de `apps/*/package.json` (nome, pacote, versão, versionCode) e dos textos. Verifica limites de caracteres, travessões, ponto médio, aspas angulares e grafias do Acordo de 1990 |
| `fastlane/metadata/android/<língua>/` | Ficha do launcher (com.osam.nothingapp), no formato fastlane lido pelo F-Droid, IzzyOnDroid e Play Store |
| `fastlane/apps/<app>/metadata/android/<língua>/` | Ficha de cada app: `title.txt`, `short_description.txt`, `full_description.txt`, `changelogs/<versionCode>.txt`, `images/icon.png` |
| `fastlane/obtainium/` | Configuração do Obtainium por pacote, `todas.json` (importação de todas de uma vez) e `ligacoes.txt` (uma ligação por app) |
| `fastlane/fdroid/metadata/<pacote>.yml` | Ficha de cada app para o repositório F-Droid próprio |
| `fastlane/fdroid-principal/com.osam.nothing.notas.yml` | Rascunho da receita para o repositório principal do F-Droid |
| `scripts/lojas/preparar-fdroid.mjs` | Descarrega os APK dos lançamentos, confirma o SHA-256 e monta o repositório F-Droid |
| `scripts/lojas/verificar-livre.mjs` | Lista as bibliotecas proprietárias na compilação Android |
| `.github/workflows/lojas.yml` | Em cada alteração de versão ou de textos, confirma que a ficha está em dia |
| `.github/workflows/fdroid-repo.yml` | Publica o repositório F-Droid próprio; só corre à mão |
| `__tests__/lojas.test.ts` | Testa o gerador, as regras de texto, os filtros do Obtainium e a escolha de versões do repositório F-Droid |

Fluxo ao publicar uma versão nova de uma app:

1. Subir a versão em `apps/<app>/package.json`.
2. Escrever as novidades dessa versão em `fastlane/textos/<app>.json`, campo `novidades`, nas duas línguas (até 500 caracteres). Sem isso, o gerador usa um texto genérico e avisa.
3. Correr `node scripts/lojas/gerar-metadados.mjs` e juntar os ficheiros alterados ao mesmo commit. O workflow Ficha das lojas falha se faltar este passo.

## Passos que são do responsável

Por ordem. Nenhum destes passos pode ser feito a partir do repositório.

1. Criar a chave de assinatura própria e os quatro segredos `NOTHING_*` (secção Assinatura). Sem ela, nenhuma loja aceita os APK e a verificação de programadores não é possível.
2. Criar conta na Android Developer Console (25 USD, verificação de identidade) e registar os pacotes com a impressão digital SHA-256 da chave (secção Verificação de programadores).
3. Rever os textos em `fastlane/textos/` (foram escritos a partir das descrições das apps e do código; confirmar que cada funcionalidade descrita está como diz).
4. Tirar as capturas de ecrã (secção Capturas).
5. Criar as contas nas lojas escolhidas e enviar os APK assinados dos lançamentos do GitHub.
6. Para o repositório F-Droid próprio: criar a chave do índice, os três segredos `FDROID_*`, correr o workflow e adicionar o repositório num telefone para confirmar.
7. Decidir o nome comercial nas lojas (secção Nome NOTHING e marcas).

## Assinatura: uma chave para todas as lojas

O Android só aceita uma actualização assinada com a mesma chave da versão instalada. Por isso o NOTHING usa uma única chave de assinatura própria para o launcher e para as 25 apps, em todas as lojas. Quem instala pela APKPure pode actualizar pelo GitHub, pela NOTHING Store ou pelo Obtainium, e vice-versa.

Hoje os workflows já assinam com a chave própria quando os segredos existem (plugins/withReleaseSigning.js, passo "Chave de assinatura" em build.yml e apps-nothing.yml). Sem segredos, assinam com a chave de depuração do Expo, que é pública e que nenhuma loja aceita.

Segredos (GitHub, Settings, Secrets and variables, Actions). A chave nunca entra no repositório.

| Segredo | Conteúdo | Usado em |
|---|---|---|
| `NOTHING_KEYSTORE_BASE64` | `base64 -w0 nothing-release.jks` | build.yml, apps-nothing.yml |
| `NOTHING_KEYSTORE_PASSWORD` | Palavra-passe do ficheiro | build.yml, apps-nothing.yml |
| `NOTHING_KEY_ALIAS` | `nothing` | build.yml, apps-nothing.yml |
| `NOTHING_KEY_PASSWORD` | Palavra-passe da chave | build.yml, apps-nothing.yml |
| `FDROID_KEYSTORE_BASE64` | `base64 -w0 fdroid-indice.p12` | fdroid-repo.yml |
| `FDROID_KEYSTORE_PASS` | Palavra-passe do ficheiro do índice | fdroid-repo.yml |
| `FDROID_KEY_PASS` | Palavra-passe da chave do índice (num ficheiro PKCS12 é igual à anterior) | fdroid-repo.yml |

Criar as chaves no computador do responsável:

```
keytool -genkeypair -v -keystore nothing-release.jks -alias nothing -keyalg RSA -keysize 4096 -validity 10000
keytool -genkeypair -v -storetype PKCS12 -keystore fdroid-indice.p12 -alias nothing-fdroid -keyalg RSA -keysize 4096 -validity 10000
keytool -list -v -keystore nothing-release.jks -alias nothing
```

O último comando mostra a impressão digital SHA-256 pedida pela Android Developer Console, pela Huawei e pela Samsung. Guardar os dois ficheiros e as palavras-passe num cofre, com cópia fora do computador. Perder a chave das APK impede actualizações em todas as lojas.

A chave do índice F-Droid é outra: assina só a lista de apps do repositório, não as APK.

Play Store: na Play App Signing, escolher "usar a minha própria chave" (exportar a chave com a ferramenta PEPK que a Play Console indica). Se a Google gerar uma chave nova, a versão da Play Store deixa de aceitar actualizações das outras lojas e vice-versa. A chave de carregamento pode ser outra.

A mudança da chave de depuração para a chave própria obriga a uma reinstalação única em quem já tem o NOTHING (docs/DISTRIBUICAO.md).

## Verificação de programadores do Android

Estado confirmado a 29/12/2026 nas páginas da Google:

- 30 de Março de 2026: a verificação abriu a todos os programadores na Play Console e na Android Developer Console.
- Agosto de 2026: contas de distribuição limitada (estudantes e amadores, sem documento de identidade, até 20 aparelhos segundo o guia e o blogue; a página de ajuda da consola indica 50) e "fluxo avançado" para instalar apps de programadores não verificados.
- 30 de Setembro de 2026: aplicação obrigatória em telefones certificados no Brasil, Indonésia, Singapura e Tailândia, para instalações a partir das lojas participantes: Google Play, Galaxy Store, Xiaomi GetApps, OPPO App Market, vivo V-Appstore, HONOR App Market e Transsion Palm Store. A Google diz que a verificação será alargada a todas as lojas de terceiros.
- 2027: alarga a todas as apps em telefones Android certificados, em todo o mundo. Angola fica incluída nessa fase.

O fluxo avançado (em distribuição desde 18 de Agosto de 2026): Opções de programador, Apps de programadores não verificados, activar, confirmar com o bloqueio do ecrã, reiniciar e esperar 24 horas; depois escolher permitir durante sete dias ou sem limite. Também funciona a instalação por ADB.

O que significa para o NOTHING:

- Sem registo, a partir de 2027 quem instalar pela APKPure, Uptodown, GitHub, Obtainium ou F-Droid num telefone certificado precisa do fluxo avançado. Na prática, a maioria das pessoas desiste. O registo resolve todas as lojas de uma vez, porque é o pacote e a chave que ficam registados, não a loja.
- Os telefones Huawei sem serviços Google (como o P40 Pro e o Mate 60) não são telefones certificados pela Google; a verificação não se aplica a eles.
- Registo: na Android Developer Console, Packages, indicar o pacote e a impressão digital SHA-256 da chave; para pacotes que já existem, assinar com a chave um APK de prova que a consola fornece (um ficheiro para a pasta assets) e carregá-lo. Pacotes a registar: `com.osam.nothingapp` e `com.osam.nothing.<app>` para cada app (lista em `fastlane/fdroid/metadata/`).
- Custo e identidade: conta de distribuição completa, 25 USD, com verificação de identidade. Para uma organização (por exemplo a OSAM, dona do prefixo `com.osam`), D-U-N-S gratuito (até 28 dias) e site verificado na Google Search Console.

Fontes: https://android-developers.googleblog.com/2026/03/android-developer-verification-rolling-out-to-all-developers.html, https://developer.android.com/developer-verification/guides, https://developer.android.com/developer-verification/guides/android-developer-console, https://support.google.com/android-developer-console/answer/16561738, https://www.androidauthority.com/google-android-advanced-flow-sideloading-rollout-begins-3700073/

## Tamanho dos APK

Lançamentos actuais: launcher `nothing.apk` com cerca de 107 MB; cada app com 40 a 42 MB. Cada APK leva as bibliotecas nativas para duas arquitecturas (armeabi-v7a e arm64-v8a, plugins/withBuildSize.js) e todo o módulo nativo modules/ponto, mesmo nas apps que só usam uma parte.

Consequências: o IzzyOnDroid reserva cerca de 30 MB por app; o GitHub Pages não aceita ficheiros acima de 100 MB, e é por isso que o repositório F-Droid próprio é publicado num lançamento e não no Pages. Recomendação técnica (trabalho de compilação, fora desta tarefa): gerar APK por arquitectura (divisão por ABI no Gradle), com versionCode diferente por arquitectura, e retirar das apps autónomas as partes de modules/ponto que não usam.

## Sabor livre (sem serviços Google)

O F-Droid proíbe e o IzzyOnDroid recusa bibliotecas proprietárias. `node scripts/lojas/verificar-livre.mjs` encontra hoje:

| Origem | Biblioteca | Para quê |
|---|---|---|
| expo-location | play-services-location | Localização (Mapas, tempo) |
| expo-notifications | firebase-messaging | Notificações remotas (as locais não precisam) |
| modules/ponto | play-services-wearable | Relógio Wear OS (Saúde, NOTHING Watch) |
| modules/ponto | play-services-nearby | Perto de mim (Conversas) |
| modules/ponto | play-services-base | Base das duas anteriores |

Proposta de sabor livre, activado por `NOTHING_SABOR=livre` (a implementar no código nativo e em app.config.js, fora desta tarefa):

1. app.config.js: com `NOTHING_SABOR=livre`, excluir do autolinking `expo-location` e usar a localização da plataforma (o módulo já tem PlatformLocation.kt, usado nos Huawei sem serviços Google).
2. Notificações: o NOTHING só usa notificações locais; trocar o expo-notifications por um módulo local de notificações no sabor livre, ou aplicar no Gradle uma exclusão do firebase-messaging com uma classe substituta.
3. modules/ponto: passar WatchModule, WatchListenerService e NearbyModule para um conjunto de fontes `gms` e ter em `livre` versões vazias (o NearbyFallback.kt já cobre Perto de mim sem Google). Declarar as dependências `com.google.android.gms` só no conjunto `gms`.
4. Confirmar com `node scripts/lojas/verificar-livre.mjs` (lista vazia) e com o scanner do F-Droid (`fdroid scanner`).

O sabor livre usa o mesmo pacote e a mesma chave; serve o F-Droid, o IzzyOnDroid e quem não tem serviços Google.

## Canais

### 1. Lançamentos do GitHub (a funcionar)

- Launcher: etiqueta `v1.0.N`, ficheiro `nothing.apk`. Apps: etiqueta `<app>-v<versão>`, ficheiro `nothing-<app>.apk` (docs/DISTRIBUICAO.md).
- O GitHub publica o SHA-256 de cada ficheiro; o launcher, a NOTHING Store e o repositório F-Droid confirmam-no antes de instalar.
- Falta: chave própria.

### 2. Obtainium

O Obtainium instala e actualiza apps directamente dos lançamentos do GitHub. Como o launcher e as 25 apps partilham o mesmo repositório, cada configuração filtra os lançamentos pelo título (`NOTHING Notas 1.0.2`) e o APK pelo nome (`nothing-notas.apk`), procura em lançamentos anteriores (`fallbackToOlderReleases`) e lê a versão da etiqueta.

- Uma app: abrir no telefone a ligação dessa app em `fastlane/obtainium/ligacoes.txt` (abre o Obtainium com tudo preenchido).
- Todas: no Obtainium, Importar/Exportar, Importar do Obtainium, escolher `fastlane/obtainium/todas.json`.
- Conta e custo: nenhum. Não há revisão.
- Checklist: [ ] chave própria; [ ] testar a ligação do launcher e de uma app num telefone; [ ] pôr as ligações no README ou na página do projecto.

Fonte: código do Obtainium (fonte GitHub, opções `filterReleaseTitlesByRegEx`, `apkFilterRegEx`, `fallbackToOlderReleases`), https://github.com/ImranR98/Obtainium

### 3. Repositório F-Droid próprio

Um repositório F-Droid que qualquer cliente F-Droid (F-Droid, Neo Store, Droid-ify) pode adicionar, com o launcher e as apps assinados pela chave própria. Não precisa de aprovação de ninguém.

Como funciona: o workflow Repositório F-Droid (`.github/workflows/fdroid-repo.yml`) gera a ficha, descarrega a versão mais recente de cada app dos lançamentos, confirma o SHA-256, corre o `fdroid update` do fdroidserver e publica o índice e os APK como anexos do lançamento com a etiqueta `repo` (marcado como pré-lançamento, para não aparecer como versão do NOTHING nem confundir a NOTHING Store).

Endereço a adicionar no telefone: `https://github.com/ruifrcosta/Nothing_to_do_rc/releases/download/repo`

Porquê um lançamento e não o GitHub Pages: o APK do launcher tem mais de 100 MB (limite de ficheiro do Pages) e as 25 apps somam mais de 1 GB (limite do site). Um lançamento aceita ficheiros até 2 GB e não acumula histórico no repositório. Limitação: um lançamento não tem pastas, por isso os ícones e capturas da ficha não aparecem no cliente F-Droid (aparecem o nome, as descrições e as novidades). Quando os APK forem divididos por arquitectura e ficarem abaixo dos limites, o mesmo índice pode passar para o Pages; activar o Pages é passo do responsável (Settings, Pages).

Checklist do responsável:

- [ ] Chave própria das APK (secção Assinatura).
- [ ] Criar `fdroid-indice.p12` e os segredos `FDROID_KEYSTORE_BASE64`, `FDROID_KEYSTORE_PASS`, `FDROID_KEY_PASS`.
- [ ] Actions, Repositório F-Droid, Run workflow, escrever `publicar`.
- [ ] No telefone, adicionar o endereço acima no F-Droid ou no Droid-ify e instalar uma app.
- [ ] Publicar a impressão digital SHA-256 da chave do índice (`keytool -list -v -keystore fdroid-indice.p12`) para quem quiser confirmar o repositório ao adicioná-lo.

Fonte: https://f-droid.org/en/docs/All_About_Descriptions_Graphics_and_Screenshots/ (estrutura fastlane e repositórios próprios)

### 4. IzzyOnDroid

Requisitos (política de inclusão, confirmada a 29/12/2026): código aberto com licença aprovada (MIT cumpre); APK assinado com chave de lançamento e disponível nos lançamentos do projecto; ficha fastlane no repositório com descrição curta, completa, ícone e capturas; sem componentes proprietários, salvo quando essenciais; nenhum rastreador; cerca de 30 MB por app.

Motivos por que não é viável hoje:

1. A política diz: "We are strongly opposed to apps which are fully or in part created by generative AI tools" e recusa apps feitas com IA generativa. Grande parte do código do NOTHING foi escrita com assistência de IA. Não deve ser omitido num pedido de inclusão.
2. Bibliotecas proprietárias (secção Sabor livre).
3. Tamanho: 40 MB por app e 107 MB no launcher, acima dos 30 MB.

O que já cumpre: licença, lançamentos com APK no GitHub, pacotes únicos, ficha fastlane do launcher na pasta padrão. As apps têm a ficha em `fastlane/apps/<app>/`, fora das pastas que o IzzyOnDroid lê sozinho: num eventual pedido, indicar esse caminho.

Fonte: https://izzyondroid.org/docs/general/AppInclusionPolicy/

### 5. F-Droid (repositório principal)

Requisitos: código livre e compilável a partir do código-fonte pelo servidor do F-Droid, com ferramentas livres; sem bibliotecas proprietárias (Google Play Services, Firebase e Crashlytics são dados como exemplos) ou um sabor sem elas; sem descarregar código executável sem consentimento; desenvolvimento público, em regra há pelo menos seis meses. O F-Droid assina as APK com a chave dele, salvo compilações reprodutíveis; quem instala pelo F-Droid não actualiza pelas outras lojas, e vice-versa.

Falta para ser viável:

1. Sabor livre.
2. versionCode do launcher: hoje é o número da compilação do GitHub Actions, escrito no app.json só durante o CI. O F-Droid precisa da versão e do versionCode no código da etiqueta. As apps já cumprem (versão em `apps/<app>/package.json`).
3. Receita: rascunho em `fastlane/fdroid-principal/com.osam.nothing.notas.yml`; validar com `fdroid build` antes de abrir o pedido em https://gitlab.com/fdroid/fdroiddata.
4. Várias apps no mesmo repositório: o F-Droid avisa que este caso não é bem suportado na leitura da ficha fastlane; por isso cada receita deve ter a descrição no próprio ficheiro.

Fontes: https://f-droid.org/en/docs/Inclusion_Policy/ e https://f-droid.org/en/docs/All_About_Descriptions_Graphics_and_Screenshots/

### 6. APKPure

- Conta: conta APKPure normal e depois registo na Developer Console (nome de programador, correio, site). Sem custo.
- Envio: nova app com nome, pacote, ícone, descrição, capturas e categoria; depois Manage Versions e carregar o APK (até 2 GB). Apps já listadas por terceiros podem ser reclamadas pelo pacote.
- Revisão: 24 a 48 horas segundo a APKPure; se passar de três dias úteis, rever as directrizes.
- Assinatura: a página não indica regras; usar a chave própria, igual em todas as lojas, para que as actualizações funcionem.
- Verificação de programadores: a APKPure não é loja participante; a partir de 2027 o registo do pacote evita o fluxo avançado a quem instala por ela.
- Checklist: [ ] chave própria; [ ] conta; [ ] 26 fichas (textos e ícone em fastlane/); [ ] capturas; [ ] enviar `nothing.apk` e `nothing-<app>.apk` do GitHub.

Fontes: https://apkpure.com/developer.html e https://apkpure.com/howto/how-to-create-apkpure-developer-console-account-for-free

### 7. Uptodown

- Conta: conta de programador da Uptodown, activada antes de usar. Os termos não indicam custo de publicação.
- Envio: ficheiros da app, descrições, ícone, imagens, classificação etária. Cada alteração volta a ser enviada.
- Revisão: processo de avaliação e controlo de qualidade da Uptodown, sem prazo publicado; a Uptodown pode retirar ou reclassificar apps.
- Assinatura: não indicada nos termos; usar a chave própria.
- Checklist: [ ] conta; [ ] classificação etária por app; [ ] enviar APK e fichas.

Fonte: https://en.uptodown.com/developers-zone/services

### 8. Aptoide

- Conta: Aptoide Connect (antigo Catappult). As apps Android enviadas manualmente só são revistas com assinatura activa: 69 USD ou 69 EUR por ano, renovação automática.
- Envio: APK assinado (e .obb se existir); o formulário pede a verificação de programador do Android e dados para o anexo de distribuição. Revisão manual; depois cada loja parceira publica ao seu ritmo.
- Recomendação: deixar para depois das lojas gratuitas.

Fontes: https://docs.connect.aptoide.com/docs/app-submission-overview e https://docs.connect.aptoide.com/docs/subscription

### 9. Huawei AppGallery

Importante para telefones Huawei sem serviços Google fora da China (P40 Pro com EMUI). As apps do NOTHING não usam HMS e não precisam de usar: funcionam na AppGallery como apps Android simples, desde que o que depende de serviços Google tenha alternativa (já é o caso: localização da plataforma e Perto de mim sem Google).

- Conta: HUAWEI ID e conta de programador, individual ou empresa, gratuita, com verificação de identidade (documento de identificação; a revisão da identidade leva um a dois dias úteis).
- Envio: APK ou App Bundle; telefones exigem binário de 64 bits (já incluído). Revisão da app: um a três dias úteis.
- China: a AppGallery chinesa exige empresa chinesa e certificado de software. O Mate 60 ALN-AL00 é da versão chinesa e não vê a AppGallery internacional; continua a instalar pelo APK (docs/HUAWEI.md).
- HarmonyOS NEXT (5 e seguintes) não instala APK.
- Checklist: [ ] HUAWEI ID e verificação de identidade; [ ] criar as apps na AppGallery Connect com os pacotes `com.osam.*`; [ ] enviar APK assinados; [ ] política de privacidade com endereço público.

Fontes: https://developer.huawei.com/consumer/en/doc/start/ibca-0000001062388135 (página da verificação individual, só abre num navegador com JavaScript) e resumo em https://www.getfeedbackkit.com/blog/galaxy-store-and-appgallery

### 10. Samsung Galaxy Store

- Conta: Samsung Seller Portal, sem custo de registo. Para distribuir apps, gratuitas ou pagas, é preciso estatuto de vendedor comercial. O nome tem de coincidir com o documento de identificação e com os dados bancários; documentos em inglês; a verificação comercial pode levar vários dias e a do D-U-N-S até dez dias úteis.
- Na prática, a Samsung trata o vendedor comercial como empresa com D-U-N-S. Se a OSAM for a titular, os pacotes `com.osam.*` já são coerentes.
- Revisão em duas fases (pré-revisão e teste em aparelho); exige API alvo 33 ou superior e binário de 64 bits.
- A Galaxy Store é loja participante da verificação de programadores desde 30/09/2026 (nas regiões iniciais).
- Checklist: [ ] decidir o titular (pessoa ou OSAM); [ ] D-U-N-S; [ ] estatuto comercial; [ ] enviar.

Fontes: https://developer.samsung.com/galaxy-store/how-to-distribute.html e https://www.getfeedbackkit.com/blog/galaxy-store-and-appgallery

### 11. Xiaomi GetApps, OPPO, vivo, HONOR e Transsion

São as lojas participantes da verificação de programadores desde 30/09/2026 e exigem identidade legal e morada verificada. O público principal do NOTHING (Angola, Huawei, Samsung) não passa por elas. Recomendação: não abrir contas agora; rever quando o NOTHING estiver registado na Android Developer Console.

Fontes: https://developer.android.com/developer-verification/guides (lista de lojas) e https://xiaomiforall.com/xiaomi-getapps-developer-verification-update/ (fonte secundária)

### 12. Amazon Appstore

Encerrada para telefones Android: desde 20/02/2025 não aceita apps novas para Android e desde 20/08/2025 deixou de funcionar em Android. Continua só nos Fire Tablet e Fire TV. Não aplicável.

Fonte: https://developer.amazon.com/apps-and-games/blogs/2025/02/upcoming-changes-to-amazon-appstore-for-android-devices-and-coins-program

### 13. Play Store

Ver docs/DISTRIBUICAO.md (compilação `NOTHING_CANAL=play`, conta de 25 USD, teste fechado com 12 testadores durante 14 dias). O perfil `producao-play` do eas.json gera esta compilação no EAS, se o responsável o preferir ao GitHub Actions.

## Regras de conteúdo que tocam as nossas apps

| Tema | Apps | Onde pesa | O que fazer |
|---|---|---|---|
| Bloqueio de anúncios por VPN | Navegador, launcher | Play Store: a VpnService só é permitida a apps cuja função principal é VPN ou segurança do aparelho, e "qualquer manipulação de anúncios que afecte a monetização" leva à recusa; declaração obrigatória. F-Droid e IzzyOnDroid aceitam | Retirar o bloqueio por VPN da compilação `NOTHING_CANAL=play`; manter nas outras lojas, com aviso claro antes de activar |
| Serviço de acessibilidade | Launcher (central, controlo do telefone) | Play Store exige declaração e divulgação em destaque; as lojas alternativas avaliam caso a caso | Manter a divulgação no assistente de configuração; descrever o uso na ficha |
| Ecrã inicial | Launcher | Aceite em todas as lojas | QUERY_ALL_PACKAGES justificado como launcher na Play Store |
| Instalar e remover apps | NOTHING Store, launcher | Play Store proíbe auto-actualização e instalação de outras apps (já tratado em `NOTHING_CANAL=play`); Galaxy Store e AppGallery tendem a recusar lojas dentro de apps | Não enviar a NOTHING Store à Play Store, Galaxy Store nem AppGallery |
| Cifra das Conversas | Conversas | Nenhuma loja Android exige declaração; a Apple exige declaração de exportação de cifra (docs/IPHONE.md) | Sem acção no Android |
| Conteúdo de terceiros | Filmes e séries, Anime e manga, Rádio, Música, Leitura, Bíblia | Todas as lojas recusam conteúdo sem licença | Só fontes de domínio público, licenças abertas ou serviços oficiais (já é a regra do projecto: IPTV agregado e manga sem licença recusados) |
| Dados de saúde | Saúde, Treino | Play Store pede declaração do Health Connect e política de privacidade | Política de privacidade com endereço público antes do primeiro envio |
| Modelo de linguagem descarregado | Launcher, Estudo | F-Droid e IzzyOnDroid proíbem descarregar código executável sem consentimento; os pesos do modelo são dados, não código | Pedir consentimento e mostrar o tamanho antes de descarregar (já é assim) |

Fonte da regra VPN: https://support.google.com/googleplay/android-developer/answer/12564964

## Nome NOTHING e marcas

A marca Nothing é usada pela Nothing Technology Limited em telefones e software Android, incluindo um ecrã inicial próprio. As lojas com revisão manual (Play Store, Galaxy Store, AppGallery, App Store da Apple) recusam apps cujo nome ou ícone possa ser confundido com outra marca. Risco a decidir pelo responsável antes dos envios a lojas com revisão: manter NOTHING, ou publicar com outro nome comercial (por exemplo FDAIE, já usado no assistente e no projecto Neon). Os textos estão centralizados em `fastlane/textos/`; trocar o nome é uma alteração num só sítio, mais o campo `nome` de cada `apps/<app>/package.json`.

## Capturas de ecrã e gráfico de destaque

Não estão no repositório; são passo do responsável ou de uma sessão com o telefone ligado.

- Capturas: em `fastlane/apps/<app>/metadata/android/<língua>/images/phoneScreenshots/` (e `fastlane/metadata/android/<língua>/images/phoneScreenshots/` para o launcher), ficheiros `1.png`, `2.png` e seguintes. PNG ou JPEG, entre 320 e 3840 píxeis no lado maior, proporção até 2:1 (regra da Play Store, a mais exigente). Três a seis por app, com dados de exemplo, sem dados pessoais nem notificações de terceiros. Podem ser as mesmas nas duas línguas se a interface estiver em português.
- Gráfico de destaque (Play Store, opcional no F-Droid): `images/featureGraphic.png`, 1024 por 500 píxeis, PNG ou JPEG sem transparência.
- Ícone: o gerador copia o ícone do módulo principal de cada app (432 por 432) para `images/icon.png`. A Play Store pede 512 por 512; a AppGallery e a Galaxy Store aceitam o ícone do próprio APK. A app APIs (catalogo) usa o ícone do launcher por não ter ícone próprio.

O gerador não apaga imagens nem o `video.txt` que o responsável junte; só reescreve os textos que gera e o ícone.

## Fontes

- Verificação de programadores: https://android-developers.googleblog.com/2026/03/android-developer-verification-rolling-out-to-all-developers.html, https://developer.android.com/developer-verification/guides, https://developer.android.com/developer-verification/guides/android-developer-console, https://support.google.com/android-developer-console/answer/16561738
- Lojas registadas na Google (programa para lojas, 10 000 USD por ano, não se aplica ao NOTHING): https://developer.android.com/registered-app-stores/enroll
- Fluxo avançado: https://www.androidauthority.com/google-android-advanced-flow-sideloading-rollout-begins-3700073/
- IzzyOnDroid: https://izzyondroid.org/docs/general/AppInclusionPolicy/
- F-Droid: https://f-droid.org/en/docs/Inclusion_Policy/, https://f-droid.org/en/docs/All_About_Descriptions_Graphics_and_Screenshots/
- APKPure: https://apkpure.com/developer.html, https://apkpure.com/howto/how-to-create-apkpure-developer-console-account-for-free
- Uptodown: https://en.uptodown.com/developers-zone/services
- Aptoide: https://docs.connect.aptoide.com/docs/app-submission-overview, https://docs.connect.aptoide.com/docs/subscription
- Samsung: https://developer.samsung.com/galaxy-store/how-to-distribute.html
- Huawei e Samsung (resumo): https://www.getfeedbackkit.com/blog/galaxy-store-and-appgallery
- Amazon: https://developer.amazon.com/apps-and-games/blogs/2025/02/upcoming-changes-to-amazon-appstore-for-android-devices-and-coins-program
- Play Store, VpnService: https://support.google.com/googleplay/android-developer/answer/12564964
- Obtainium: https://github.com/ImranR98/Obtainium
