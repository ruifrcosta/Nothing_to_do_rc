<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/readme/logo-escuro.svg">
  <source media="(prefers-color-scheme: light)" srcset=".github/readme/logo-claro.svg">
  <img src=".github/readme/logo-escuro.svg" alt="Logótipo do FDAIE OS: a palavra FDAIE e as três barras vermelhas" width="96">
</picture>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/readme/hero-escuro.svg">
  <source media="(prefers-color-scheme: light)" srcset=".github/readme/hero-claro.svg">
  <img src=".github/readme/hero-escuro.svg" alt="FDAIE OS. Ecrã inicial para Android e 27 apps, com o agente FDAIE no telefone. Think. Engineer. Execute." width="100%">
</picture>

<br>

<a href="https://github.com/ruifrcosta/Nothing_to_do_rc/releases/latest/download/nothing.apk">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/readme/botao-escuro.svg">
  <source media="(prefers-color-scheme: light)" srcset=".github/readme/botao-claro.svg">
  <img src=".github/readme/botao-escuro.svg" alt="Descarregar o APK do FDAIE OS" width="420">
</picture>
</a>

<p><a href="https://github.com/ruifrcosta/Nothing_to_do_rc/releases/latest/download/nothing.apk">Descarregar nothing.apk</a> &nbsp;&nbsp; <a href="https://github.com/ruifrcosta/Nothing_to_do_rc/releases">Todas as versões</a> &nbsp;&nbsp; <a href="LICENSE">Licença MIT</a></p>

</div>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/readme/numeros-escuro.svg">
  <source media="(prefers-color-scheme: light)" srcset=".github/readme/numeros-claro.svg">
  <img src=".github/readme/numeros-escuro.svg" alt="27 apps, 46 temas, 10 fundos gerados, licença MIT" width="100%">
</picture>

## O que é o FDAIE OS

O FDAIE OS é um ecrã inicial para Android com 27 apps próprias, o agente FDAIE a correr no telefone e uma identidade visual única: a da marca FDE/AI (Forward Deployed AI Engineering), em preto, osso e um vermelho, com letra própria. É um projecto de código aberto de Rui Costa, publicado com a licença MIT.

O launcher substitui o ecrã inicial do Android e junta as apps instaladas às do FDAIE OS. Cada app do FDAIE OS é também uma app Android verdadeira, com tarefa própria nos Recentes, e pode ser instalada sozinha. O plano para passar a sistema operativo próprio está em [docs/os/FDAIE-OS.md](docs/os/FDAIE-OS.md).

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/readme/titulo-instalar-escuro.svg">
  <source media="(prefers-color-scheme: light)" srcset=".github/readme/titulo-instalar-claro.svg">
  <img src=".github/readme/titulo-instalar-escuro.svg" alt="01 Instalar" width="100%">
</picture>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/readme/passos-escuro.svg">
  <source media="(prefers-color-scheme: light)" srcset=".github/readme/passos-claro.svg">
  <img src=".github/readme/passos-escuro.svg" alt="Instalar em quatro passos: descarregar, permitir, instalar e escolher o FDAIE OS como ecrã inicial." width="100%">
</picture>

**Pelos lançamentos do GitHub.** Cada envio para `main` compila o launcher e publica um lançamento `v1.0.N` com o ficheiro `nothing.apk` (a versão mais recente, a 31/12/2026, é a v1.0.45). As apps sozinhas têm lançamentos próprios, com a etiqueta `<app>-v<versão>` (por exemplo `treino-v2.0.2`) e o ficheiro `nothing-<app>.apk`.

1. No telefone, toque em **Descarregar APK** acima. O ficheiro vai para Transferências.
2. Abra o ficheiro. Na primeira vez, o Android pede para **Instalar apps desconhecidas** a partir da app que abriu o ficheiro: active **Permitir** e volte.
3. Se o Google Play Protect avisar que não conhece a app, toque em **Mais detalhes, Instalar mesmo assim**. O aviso aparece porque a app não vem da Play Store.
4. Abra o FDAIE OS e, quando pedir, escolha-o como ecrã inicial. Para voltar ao anterior: **Definições, Apps, Apps predefinidas, Ecrã inicial**.

**Pelo Obtainium.** O Obtainium instala e actualiza as apps directamente dos lançamentos do GitHub. As ligações de cada app estão em [fastlane/obtainium/ligacoes.txt](fastlane/obtainium/ligacoes.txt) e todas juntas em `fastlane/obtainium/todas.json` (importar no Obtainium).

**Outras lojas.** APKPure, Uptodown, AppGallery e um repositório F-Droid próprio têm as fichas prontas; o estado de cada loja está em [docs/DISTRIBUICAO-LOJAS.md](docs/DISTRIBUICAO-LOJAS.md).

Para actualizar, instale o APK mais recente por cima. Os dados guardados mantêm-se, desde que a assinatura seja a mesma ([docs/DISTRIBUICAO.md](docs/DISTRIBUICAO.md)).

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/readme/titulo-apps-escuro.svg">
  <source media="(prefers-color-scheme: light)" srcset=".github/readme/titulo-apps-claro.svg">
  <img src=".github/readme/titulo-apps-escuro.svg" alt="02 Apps" width="100%">
</picture>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/readme/apps-escuro.svg">
  <source media="(prefers-color-scheme: light)" srcset=".github/readme/apps-claro.svg">
  <img src=".github/readme/apps-escuro.svg" alt="As 27 apps do FDAIE OS, em seis grupos" width="100%">
</picture>

<details>
<summary>O que cada app faz</summary>
<br>

| Grupo | App | O que faz |
|---|---|---|
| Dia a dia | Agenda | Calendário do telefone e eventos locais |
| | Tarefas | Tarefas com prazos, listas e lembretes |
| | Notas | Notas com pastas, etiquetas e anexos |
| | Relógio | Alarmes, temporizador, cronómetro e relógio mundial, sem outra app |
| | Correio | Correio com contas IMAP e SMTP reais |
| | Carteira | Cartões, recibos e despesas, guardados no telefone |
| Ouvir e ver | Música | Música de fontes abertas, biblioteca local, transferências e leitor |
| | Rádio | Rádios abertas de todo o mundo |
| | Filmes e séries | Filmes, séries e televisão de fontes abertas e oficiais |
| | Anime e manga | Anime e manga de fontes oficiais e licenciadas |
| | Centro de som | Volumes, modos e equalização do telefone |
| Ler e aprender | Leitura | Livros e textos de domínio público |
| | Bíblia | Traduções de domínio público, versículo do dia e planos de leitura |
| | Estudo | Artigos científicos abertos, cartões de repetição espaçada e o modelo FDAIE do telefone |
| | Academia FDAIE | Jogos curtos de compatibilidades, arquitectura, agentes, diagnóstico e raciocínio, com revisão espaçada, rankings e Treinador |
| | Notícias | Notícias de fontes abertas, por tema |
| | PDF | Leitor e ferramentas de PDF |
| | Motivação | Frases e objectivos do dia |
| Saúde e família | Saúde | Saúde, jejum, bem-estar e calorias, com ligação ao relógio |
| | Treino | Planos por objectivo, sessão guiada, recordes, progressão e treinador no telefone |
| | Família | Localização, lugares, tempo de ecrã e limites para crianças, tudo aceite por cada membro |
| Ligar e explorar | Conversas | Conversas cifradas ponta a ponta com sigilo futuro, anexos, estados e Cofre |
| | Navegador | Navegador interno com leitor de vídeo |
| | Mapas | Mapas abertos, pesquisa de lugares e tempo |
| | Ficheiros | Fotografias, vídeos, áudio, documentos e transferências do telefone |
| Loja e dados | Loja FDAIE | Apps livres e as apps do FDAIE OS |
| | APIs | Catálogo das APIs públicas que as apps usam |

As versões de cada app estão em `apps/<nome>/package.json` e na imagem acima, gerada a partir desses ficheiros.

</details>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/readme/titulo-destaques-escuro.svg">
  <source media="(prefers-color-scheme: light)" srcset=".github/readme/titulo-destaques-claro.svg">
  <img src=".github/readme/titulo-destaques-escuro.svg" alt="03 Destaques" width="100%">
</picture>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/readme/destaques-escuro.svg">
  <source media="(prefers-color-scheme: light)" srcset=".github/readme/destaques-claro.svg">
  <img src=".github/readme/destaques-escuro.svg" alt="Destaques: Personalizar, letra FDAIE, centro próprio, apps como apps reais, agente local, Família com consentimento, teclado e fundos animados." width="100%">
</picture>

- **Personalizar.** Um só ecrã para o aspecto todo, com pré-visualização verdadeira do início e do bloqueio, Desfazer e códigos de partilha `FD1`. [docs/PERSONALIZAR.md](docs/PERSONALIZAR.md)
- **Letra FDAIE.** Família própria em seis estilos (Display, Display Itálico, Texto, Médio, Negrito e Mono), derivada de Archivo e JetBrains Mono sob a SIL OFL 1.1, com a barra da marca redesenhada. [docs/os/IDENTIDADE-FDAIE.md](docs/os/IDENTIDADE-FDAIE.md)
- **Centro próprio.** Notificações e controlos desenhados pelo FDAIE OS, com o tema e a letra escolhidos. [docs/TEMA-SISTEMA.md](docs/TEMA-SISTEMA.md)
- **Apps como apps reais.** Cada app abre numa tarefa própria do Android, com cartão nos Recentes e ícone próprio. [docs/APPS-REAIS.md](docs/APPS-REAIS.md)
- **Agente local.** O FDAIE percebe pedidos em português, divide-os em passos e usa as ferramentas das apps, com um modelo no telefone (llama.cpp) ou, sem modelo, com regras. [docs/AGENTE.md](docs/AGENTE.md)
- **Família com consentimento.** Nada é partilhado sem a pessoa aceitar no próprio telefone, função a função; sem modo invisível, com cifra ponta a ponta. [docs/FAMILIA.md](docs/FAMILIA.md)
- **Teclado.** Teclado próprio em Kotlin, que abre logo, segue as cores do tema e não usa a internet. [docs/TECLADO.md](docs/TECLADO.md)
- **Fundos.** Dez fundos gerados no telefone, quatro deles da marca (Grelha, Faixa, Desenho e Barras), e fundos animados que reagem ao toque, no início e no bloqueio.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/readme/titulo-principios-escuro.svg">
  <source media="(prefers-color-scheme: light)" srcset=".github/readme/titulo-principios-claro.svg">
  <img src=".github/readme/titulo-principios-escuro.svg" alt="04 Princípios" width="100%">
</picture>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/readme/principios-escuro.svg">
  <source media="(prefers-color-scheme: light)" srcset=".github/readme/principios-claro.svg">
  <img src=".github/readme/principios-escuro.svg" alt="Princípios: privacidade, agente no telefone, código aberto e fontes legais." width="100%">
</picture>

- **Privacidade.** Tarefas, notas, progresso, favoritos, aprendizagem do ecrã inicial e preferências ficam no telefone. A localização só é usada enquanto a app está aberta e não é guardada.
- **Agente no telefone.** A conversa, a memória e as tarefas do FDAIE não saem do aparelho. O ficheiro do modelo é descarregado uma vez, a pedido, da Hugging Face, com a licença mostrada antes.
- **Código aberto.** Código com licença MIT, letras com SIL OFL 1.1. Nenhuma chave secreta no repositório: os valores opcionais estão em `.env.example`.
- **Fontes legais.** Só APIs públicas documentadas, conteúdo de domínio público e serviços oficiais ([docs/APIS.md](docs/APIS.md)). Quando falta uma app externa, o FDAIE OS avisa e abre a loja oficial, nunca simula uma instalação.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/readme/titulo-aparelhos-escuro.svg">
  <source media="(prefers-color-scheme: light)" srcset=".github/readme/titulo-aparelhos-claro.svg">
  <img src=".github/readme/titulo-aparelhos-escuro.svg" alt="05 Aparelhos" width="100%">
</picture>

| Aparelho | Situação |
|---|---|
| Telefones e tablets Android 8.0 ou superior | Suportados (processadores armeabi-v7a e arm64-v8a). Nos tablets a grelha vai até 8 colunas e o ecrã roda |
| Samsung (One UI) | Suportado. Se o bloqueio não mudar de fundo, desligue o bloqueio dinâmico em Fundo e estilo |
| Huawei e Honor com EMUI ou HarmonyOS até 4 | Apps e fundos funcionam. Nos modelos chineses (por exemplo Mate 60 ALN-AL00) a Huawei não deixa escolher outro ecrã inicial ([docs/HUAWEI.md](docs/HUAWEI.md)) |
| HarmonyOS NEXT (5.0 e seguintes) | Não instala APK Android |
| iPhone e iPad | O iOS não deixa substituir o ecrã inicial. As apps podem passar para o iOS; plano em [docs/IPHONE.md](docs/IPHONE.md) |

O Android não deixa um launcher substituir a barra de estado, a cortina do sistema nem o bloqueio seguro: o centro próprio e os fundos de bloqueio do FDAIE OS trabalham por cima disso, e o PIN e a biometria continuam a ser os do Android.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/readme/titulo-documentacao-escuro.svg">
  <source media="(prefers-color-scheme: light)" srcset=".github/readme/titulo-documentacao-claro.svg">
  <img src=".github/readme/titulo-documentacao-escuro.svg" alt="06 Documentação" width="100%">
</picture>

| Tema | Documento |
|---|---|
| Identidade visual, letra, cores e motivos | [docs/os/IDENTIDADE-FDAIE.md](docs/os/IDENTIDADE-FDAIE.md) |
| Arquitectura do monorepo e regras de dependência | [docs/ARQUITECTURA.md](docs/ARQUITECTURA.md) |
| Sistema de desenho (componentes) | [docs/COMPONENTES.md](docs/COMPONENTES.md) |
| Personalizar e letra própria | [docs/PERSONALIZAR.md](docs/PERSONALIZAR.md) |
| Agente FDAIE e motores de IA | [docs/AGENTE.md](docs/AGENTE.md), [docs/RUNTIMES-IA.md](docs/RUNTIMES-IA.md) |
| API de acções (`nothingapp://api/...`) | [docs/API.md](docs/API.md) |
| Fontes de dados e licenças | [docs/APIS.md](docs/APIS.md), [docs/MATRIZ-APIS.md](docs/MATRIZ-APIS.md) |
| Música | [docs/MUSICA.md](docs/MUSICA.md) |
| Família | [docs/FAMILIA.md](docs/FAMILIA.md) |
| Academia FDAIE | [docs/ACADEMIA.md](docs/ACADEMIA.md) |
| Conversas | [docs/CONVERSAS.md](docs/CONVERSAS.md) |
| Teclado | [docs/TECLADO.md](docs/TECLADO.md) |
| Apps como apps reais | [docs/APPS-REAIS.md](docs/APPS-REAIS.md) |
| Distribuição, assinatura e lojas | [docs/DISTRIBUICAO.md](docs/DISTRIBUICAO.md), [docs/DISTRIBUICAO-LOJAS.md](docs/DISTRIBUICAO-LOJAS.md) |
| Plano do sistema operativo | [docs/os/FDAIE-OS.md](docs/os/FDAIE-OS.md) |

## Desenvolvimento

Requisitos: Node 20 ou superior. Expo SDK 58, React Native 0.88, TypeScript.

```sh
npm install
npx expo start --web            # pré-visualização no navegador
npx tsc --noEmit                # tipos
npm test -- --ci                # testes
node scripts/ui-auditoria.mjs   # cores, letras e espaços só pelo sistema de desenho
npx expo prebuild -p android && cd android && ./gradlew assembleRelease
```

Cada app compila também sozinha: `NOTHING_APP=<nome>` (ver [docs/ARQUITECTURA.md](docs/ARQUITECTURA.md)). As regras para quem trabalha no código estão em [AGENTS.md](AGENTS.md).

```
App.tsx, app.config.js   launcher e apps autónomas (NOTHING_APP=<nome>)
launcher/                ecrã inicial, gaveta, Personalizar, centro, FDAIE
apps/<nome>/             as 27 apps, cada uma com package.json e versão própria
packages/core            navegação, dados locais, temas, letra, fundos, rede
packages/ui              sistema de desenho, motivos da marca, ícones, movimento
packages/services        contas, sincronização, media, agente, família, centro
packages/native          ponte para modules/ponto (Kotlin)
modules/ponto            código nativo: teclado, centro, fundos, widgets, relógio
assets/fonts             letra FDAIE (Propria-*) e as outras letras OFL
scripts/                 auditorias, lojas, letra FDAIE, imagens do README
```

As imagens deste README são geradas: `python3 scripts/readme/gerar.py .github/readme` (a letra para os SVG prepara-se com `scripts/readme/fontes.py`).

## Contribuir

Contribuições por pedido de alteração (pull request), com testes a passar. Regras em [CONTRIBUTING.md](CONTRIBUTING.md). Falhas de segurança: relato privado, como diz [SECURITY.md](SECURITY.md).

## Licença

Código com a licença MIT: pode usar, alterar e distribuir, mantendo o aviso de direitos de autor ([LICENSE](LICENSE)). A letra FDAIE (`assets/fonts/Propria-*.ttf`) é uma versão modificada de Archivo e JetBrains Mono, sob a SIL Open Font License 1.1 ([assets/fonts/LICENCA-Propria.txt](assets/fonts/LICENCA-Propria.txt)). As outras letras incluídas (Doto, Space Grotesk, Outfit, IBM Plex Sans, JetBrains Mono) seguem também a SIL OFL 1.1, com as licenças em `assets/fonts`.
