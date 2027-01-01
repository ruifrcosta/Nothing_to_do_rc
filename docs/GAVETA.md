# Gaveta de apps

Versão 1, 01/01/2027. A gaveta do FDAIE OS tem três arrumações, escolhidas no Personalizar (separador Disposição, secção Organizar a gaveta) ou nas opções da gaveta (os três pontos ao lado da pesquisa):

| Arrumação | O que mostra |
| --- | --- |
| Categorias (por omissão) | Mosaicos por categoria, como a Biblioteca de apps do iPhone, com Sugestões e Adicionadas recentemente no topo |
| Lista A a Z | Todas as apps por ordem alfabética, com o índice de letras na beira |
| Grelha | A grelha de ícones de antes: pastas, separadores, três ordens, arrastar para criar pastas |

A escolha muda logo, sem Aplicar: a pré-visualização do Personalizar não mostra a gaveta.

## Categorias

### Ecrã

- Em cima: a pesquisa, as apps recentes e as opções.
- Mosaicos dois a dois (três num ecrã de 600 pontos, quatro a partir de 900). Cada mosaico é um quadrado com quatro lugares: três ícones grandes, que abrem a app, e um grupo de quatro ícones pequenos, que abre a categoria inteira. Com quatro apps ou menos são quatro ícones grandes.
- O nome por baixo do mosaico, na letra mono da marca, abre a categoria; tocar sem largar abre Categoria (mudar o nome, esconder).
- Primeiro mosaico: **Sugestões**, as apps previstas para esta hora pelo que o FDAIE aprendeu (`nextApps` de `packages/core/learn.ts`), completadas pelas mais usadas. Tem os cantos da marca (Enquadrar), que marcam o agora; é o único motivo da marca no ecrã.
- Segundo: **Adicionadas recentemente**, as apps instaladas nos últimos 30 dias, a mais nova primeiro (data de instalação do Android; sem o módulo nativo, a data em que o FDAIE viu a app pela primeira vez).
- Depois as categorias com apps. A ordem segue o uso total de cada categoria, como no iPhone, com Outras sempre no fim; em Gerir categorias pode escolher A minha ordem.
- Dentro de cada categoria as apps vêm pela ordem de uso.
- Categoria aberta: todas as apps em grelha, com Voltar (também o Voltar do Android) e Gerir.
- Tocar sem largar numa app: o menu de sempre, com Mover para categoria logo a seguir a Abrir.

### Lista de A a Z

- Tocar na pesquisa abre a lista de A a Z com o teclado; puxar para baixo nos mosaicos, a partir do topo, abre a lista sem teclado. Enquanto se puxa aparece Puxe para ver de A a Z; passado o limite, vibra.
- Escrever filtra a lista; cada resultado mostra a categoria por baixo do nome.
- Categorias, ao lado da pesquisa, ou o Voltar do Android, regressa aos mosaicos.
- O índice de letras é o mesmo do modo Lista do ecrã inicial (`launcher/home/ecra/lista.ts`): efeito de onda, letras sem apps esbatidas e vibração a cada letra.

### Gestos

- Puxar para baixo a partir do cabeçalho (pega e pesquisa) fecha a gaveta, em qualquer arrumação.
- Nos mosaicos e numa categoria aberta, puxar o corpo abre a lista de A a Z em vez de fechar.
- Na lista e na grelha, puxar para baixo no topo fecha, como antes.

### Categorias e regras

Categorias: FDAIE, Social e Conversas, Produtividade e Finanças, Utilidades, Criatividade, Entretenimento, Música e Áudio, Leitura e Notícias, Saúde e Desporto, Educação, Jogos, Viagens e Mapas, Compras e Comida, Informação e Referência, Outras.

O pedido tinha também Informação e Leitura, que se sobrepunha a Leitura e Notícias. Ficou Informação e Referência (tempo, Wikipedia, dicionários, motores de pesquisa), para não haver dois mosaicos com as mesmas apps. O nome muda-se em Gerir categorias.

Cada app vai para uma categoria, por esta ordem (`launcher/home/gaveta/categorias.ts`):

1. a escolha da pessoa (Mover para categoria), guardada pelo pacote, por isso sobrevive às actualizações;
2. as apps do FDAIE: os módulos do launcher e as versões autónomas `com.osam.nothing.*` vão para FDAIE;
3. a lista de pacotes conhecidos (`PACOTES`): WhatsApp, Telegram, Instagram, Gmail, Chrome, YouTube, Spotify, Maps, Uber, Duolingo, Strava, cerca de 260 pacotes ao todo;
4. a categoria que a própria app declara ao Android (`ApplicationInfo.category`, Android 8 ou superior): jogo, áudio, vídeo, imagem, social, notícias, mapas, produtividade, acessibilidade;
5. famílias de pacotes (`com.supercell.`, `com.king.`, `com.microsoft.office.`);
6. nomes de serviços de Angola sem pacote fixo conhecido (`NOMES`): BAI, BFA, BIC, Multicaixa Express, Atlântico, BPC, Unitel Money, e-Kwanza, Unitel, Africell, Yango, TAAG, Tupuca, Kero, Shoprite, DStv, ZAP, Jornal de Angola; comparados por palavra inteira (Baidu não é o BAI), no nome e no pacote;
7. palavras no nome (peso 2) e no pacote (peso 1), por exemplo banco, rádio, treino, tempo, taxi, entrega;
8. apps do sistema vão para Utilidades; o resto para Outras.

Escolher numa app a categoria que o FDAIE escolheria apaga a escolha guardada. Mover mostra um aviso com Desfazer.

### Gerir categorias

Nas opções da gaveta ou no Personalizar: ordem (Pelo uso ou A minha ordem, com subir e descer), mostrar ou esconder cada categoria (as apps de uma escondida continuam na lista e na pesquisa), mudar o nome (tocar no nome) e Repor as categorias (com Desfazer). Sugestões e Adicionadas recentemente ligam e desligam em Organizar a gaveta.

## Guardado no telefone

| Chave | O quê |
| --- | --- |
| `gaveta:arrumacao` | modo, Sugestões, Adicionadas recentemente, apps movidas, nomes, categorias escondidas, ordem (`normalizarArrumacao` aceita dados antigos ou estragados) |
| `gaveta:meta` | por pacote: categoria do Android, primeira instalação, app do sistema |

Nada sai do telefone.

## Desempenho

- Mosaicos e lista virtualizados com alturas fixas (`getItemLayout`), ícones memorizados (`IconFace`).
- A categoria automática de cada app calcula-se uma vez e fica em cache (`CacheCategorias`); 220 apps montam em poucos milissegundos (teste).
- Os dados nativos só são pedidos para pacotes novos: instalar uma app lê só essa; as removidas saem da cache. A lista de apps recarrega quando o Android avisa de uma instalação, remoção ou actualização (`Ponto.appsChanged`, como antes).
- Com menos movimento, a categoria aberta aparece sem escala e o indicador do puxar volta sem mola.

## Acessibilidade

Cada ícone grande lê-se pelo nome da app, com a dica do toque sem largar; o grupo pequeno lê-se Abrir Categoria, mais N apps; o mosaico lê o nome e o número de apps; o índice de letras é ajustável; o nome de cada categoria é cabeçalho na categoria aberta.

## Código

| Ficheiro | O quê |
| --- | --- |
| `launcher/home/gaveta/categorias.ts` | lógica pura: categorias, regras, arrumação, mosaicos, peças do mosaico |
| `launcher/home/gaveta/estado.ts` | arrumação guardada, dados nativos em cache, apps a fingir na exportação web (`window.__gavetaDemo`, só na web) |
| `launcher/home/gaveta/nativo.ts` | ponte para o módulo nativo `PontoGaveta` |
| `launcher/home/gaveta/biblioteca.tsx` | mosaicos, puxar para A a Z, categoria aberta |
| `launcher/home/gaveta/listaAZ.tsx` | lista de A a Z com índice |
| `launcher/home/gaveta/gerir.tsx` | Mover para categoria, Categoria, Categorias da gaveta |
| `launcher/home/gaveta/definicoes.tsx` | Organizar a gaveta (Personalizar e opções da gaveta) |
| `launcher/home/drawer.tsx` | a gaveta: escolhe a vista, gestos, menu, pastas e grelha |
| `modules/ponto/android/.../GavetaModule.kt` | `appMeta(pacotes)`: categoria do Android, primeira instalação, app do sistema |

Testes em `__tests__/gaveta-categorias.test.ts`.

## Precisa do telefone

- Confirmar os nomes de pacote dos bancos e serviços angolanos instalados (BAI Directo, BFA Net, BIC, Multicaixa Express, Unitel Money) e, se forem estáveis, passá-los de `NOMES` para `PACOTES`.
- O puxar para A a Z com o dedo num telefone médio: a lista rola de forma nativa, o indicador segue os eventos de toque.
- Registar o módulo nativo: `expo.modules.ponto.GavetaModule` em `modules/ponto/expo-module.config.json`. Sem ele a gaveta funciona, só sem a categoria declarada pelas apps e com a data em que o FDAIE viu cada app.
- 200 apps ou mais reais, com ícones verdadeiros, a abrir a gaveta a 60 fotogramas.
