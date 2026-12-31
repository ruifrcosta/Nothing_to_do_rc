# Música e Anime: catálogo aberto, transferências e função catalogo

Estado: 31 de Dezembro de 2026. Apps: Música 1.1.0 (`apps/musica`), Anime e manga 1.1.0 (`apps/anime`).

## Limites decididos

O pedido incluía converter vídeos do YouTube em música, usar engenharia inversa para criar APIs e transferir episódios de anime. Ficou assim, por razões legais e de distribuição nas lojas:

* **YouTube.** Não há extracção de áudio nem transferência de vídeos do YouTube, nem de qualquer serviço cujos termos o proíbam. Os termos do YouTube não permitem descarregar nem separar o áudio sem autorização, e uma app com essa função é retirada das lojas (incluindo as não oficiais que seguem pedidos de remoção). O YouTube continua a tocar dentro do NOTHING só pelo leitor incorporado oficial.
* **Engenharia inversa.** Não se usam APIs privadas de Spotify, YouTube, Deezer completo ou semelhantes. A "API própria" pedida existe, mas é construída sobre APIs públicas e documentadas: é a função `catalogo` da Neon, que agrega e normaliza fontes abertas.
* **Anime.** Só metadados (AniList, Jikan, Kitsu, MangaDex) e ligações para os serviços oficiais. Episódios grátis só dos canais oficiais dos licenciadores, no leitor incorporado. Nenhuma transferência de episódios.
* **Transferências.** Só música, audiolivros e episódios cuja licença o permite. Cada faixa mostra a licença e a atribuição, também no ecrã Transferências.
* **Letras.** Não há fonte aberta de letras com licença para mostrar na app; a funcionalidade fica de fora até haver uma.

## Fontes e licenças

| Fonte | O que dá | Licença | Transferir no telefone |
| --- | --- | --- | --- |
| Audius (API pública, sem chave, `app_name=NOTHING`) | Faixas completas, artistas, listas, em alta por género | Publicada pelo artista, termos do Audius | Só quando o artista marcou a faixa como transferível (`is_downloadable`), pelo ponto `/v1/tracks/{id}/download` |
| Jamendo (chave pública `client_id`) | Faixas completas, álbuns, artistas, etiquetas de estado de espírito, mais ouvidas | Creative Commons, por faixa (`license_ccurl`) | Só com `audiodownload_allowed` |
| Internet Archive: netlabels | Álbuns de editoras independentes | Creative Commons ou domínio público, por item | Sim |
| Internet Archive: Live Music Archive (etree) | Concertos ao vivo | Partilha não comercial autorizada pela banda | Sim, excepto itens só para ouvir (`stream_only`) |
| Internet Archive: Free Music Archive (colecção espelho) | Faixas do antigo FMA | Creative Commons, por item | Sim, quando o item traz a licença |
| Internet Archive: Musopen | Clássica gravada para domínio público | Domínio público ou CC0 | Sim |
| Internet Archive: áudio da comunidade | Vários | Só itens com licença CC ou domínio público | Sim, com licença |
| ccMixter (API de consulta, sem chave) | Remisturas e faixas | Creative Commons, por faixa | Sim |
| LibriVox (API, sem chave) | Audiolivros e histórias | Domínio público | Sim |
| Podcasts (directório iTunes Search, áudio do feed RSS de cada podcast) | Episódios | Do autor do podcast; o ficheiro é publicado no feed para transferir | Sim, o ficheiro do próprio feed |
| Deezer (API pública, sem chave) | Tops e amostras oficiais de 30 segundos | Amostra | Nunca |
| MusicBrainz, Cover Art Archive, ListenBrainz, Last.fm | Fichas, capas, estatísticas, semelhantes | CC0 e termos de cada um | Não se aplica |

Regra única em `packages/services/musica/licencas.ts` (`downloadAllowed`), usada pela app e pela função. A app volta a confirmar com `canDownload` (`packages/core/playerLogic.ts`) antes de cada transferência.

### Tamanho do catálogo

Ordem de grandeza publicada pelas próprias fontes (não medida a partir daqui; confirmar no telefone): Jamendo, mais de 600 mil faixas; Live Music Archive, mais de 250 mil gravações; Free Music Archive, cerca de 100 mil faixas; LibriVox, mais de 20 mil audiolivros; Audius, milhões de faixas publicadas por artistas (a parte transferível é a que cada artista escolhe); netlabels e ccMixter, dezenas de milhares de itens. Não há limites artificiais: todas as listas do catálogo têm páginas seguintes até a fonte acabar.

## Arquitectura

```
packages/services/musica/
  licencas.ts        licenças, regra de transferência, atribuição
  esquema.ts         CatTrack, CatAlbum, CatArtist, Page; toPlayerTrack
  normalizar.ts      um normalizador por fonte (Audius, Jamendo, Internet Archive, ccMixter, LibriVox, RSS, Deezer)
  hosts.ts           conjunto de nós com recurso (Audius); o último que respondeu primeiro, os que falham ficam 5 min de parte
  generos.ts         géneros (lusofonia primeiro) e estados de espírito com o termo de cada fonte; colecções do Internet Archive
  fontes.ts          pedidos com paginação real; recebe o Fetcher de quem chama
  agregador.ts       pesquisa, navegação, tops, artista, álbum, faixa e rádio sobre todas as fontes, com cursor multi-fonte
  catalogo.ts        cliente para as apps: função catalogo quando configurada, fontes directas sem ela ou se falhar
  radio.ts           fila sem fim: sem repetidos, sem o mesmo artista seguido
  transferencias.ts  máquina de estados das transferências
```

Os ficheiros sem React (`licencas`, `esquema`, `normalizar`, `hosts`, `generos`, `fontes`, `agregador`, `radio`, `transferencias`) correm iguais na app e na função.

### Paginação entre fontes

O cursor guarda o deslocamento de cada fonte (`au:30,jam:30,cc:30`). Cada página pede a todas as fontes que ainda têm resultados, alterna-as e tira repetidos (mesmo título e artista). Uma fonte que acaba sai do cursor; uma que falha fica de fora dessa página e volta a ser pedida na seguinte. O deslocamento avança pelo número de itens que a fonte devolveu antes de filtrar faixas pagas ou apagadas, para não repetir nem saltar resultados.

### Audius em telefones

`api.audius.co` falhou em telefones. O cliente tenta, por ordem: o último nó que respondeu (guardado no telefone), `api.audius.co`, nós conhecidos (`discoveryprovider`, `discoveryprovider2`, `discoveryprovider3`) e, só quando todos falham, a lista de nós que `api.audius.co` devolve.

## App Música

Ecrãs novos: Explorar (`explorar`), género ou estado de espírito sem fim (`cgenero`), tops por período e género (`ctops`), colecções do Internet Archive (`colecao`), álbum (`calbum`), artista (`cartista`), todas as faixas de uma pesquisa (`cfaixas`) e Transferências (`transferencias`). Os ecrãs antigos continuam; a pesquisa tem a ligação "Todas as faixas, de todas as fontes".

* **Cada linha de faixa** mostra artista, licença e estado no telefone. A folha da faixa mostra a atribuição completa, "Transferir" só quando a licença deixa, "Só para ouvir" quando não, "Exportar para a pasta Música" e "Rádio a partir desta faixa".
* **Rádio sem fim.** O leitor (`packages/core/player.tsx`) tem `setQueueExtender`: quando faltam duas ou menos faixas, pede mais e junta-as sem repetir. Usado por "Tocar sem fim" nos géneros e tops, por "Rádio do artista" e por "Rádio a partir desta faixa". Uma escolha nova desliga a rádio.
* **A tocar.** Capa grande, barra de pontos, fila com arrastar, temporizador (minutos ou fim da faixa), transição suave, licença da faixa por baixo do artista. "Equalizador" abre o Centro de som quando está instalado no launcher (`hasModule('sound')`); o expo-audio não tem equalização própria.
* **Ficheiros locais.** As faixas transferidas tocam do ficheiro (`withLocal`), com os mesmos controlos no ecrã bloqueado.

### Transferências

Máquina de estados em `transferencias.ts` (fila, a transferir, em pausa, no telefone, falhou), ligada ao `expo-file-system` (API legada, `createDownloadResumable`) em `apps/musica/downloads.ts`.

* Faixa, álbum, lista ou podcast inteiro ("Transferir tudo", "Transferir o resto").
* Duas transferências em paralelo por omissão (1 a 3 nas opções); progresso, pausa e retoma (o estado para retomar fica guardado ao fechar a app); três tentativas automáticas, depois "Repetir".
* Limite de espaço (512 MB a 10 GB, ou sem limite; 2 GB por omissão): com o limite atingido, nada novo começa e a fila diz porquê.
* Favoritas transferidas sozinhas, desligado por omissão; as automáticas só correm em Wi-Fi, salvo escolha em contrário. O tipo de rede vem do módulo nativo Ponto (`controlState().network`); sem essa informação, as automáticas esperam.
* Ecrã Transferências: tamanho de cada faixa, total usado, apagar, transferir de novo, exportar.
* Exportar para a pasta Música: Storage Access Framework do Android. O telefone pede uma vez a pasta (sugere `Music`); a cópia é escrita lá. Ficheiros acima de 80 MB não se exportam (ouvem-se na app). Com `expo-media-library` a exportação podia ir directamente para a biblioteca de música do telefone; não foi instalado.
* A lista antiga (`audio:downloads`) passa sozinha para o gestor novo (`audio:transferencias`).

## Função catalogo (Neon)

`db/neon/functions/catalogo/index.ts` (entrada) e `handler.ts` (lógica testada). **Escrita, não publicada.**

Pontos, todos GET e JSON: `/saude`, `/v1/search?q=&cursor=`, `/v1/browse?genre=|mood=&cursor=`, `/v1/charts?genre=&time=&cursor=`, `/v1/albums?collection=&genre=&term=&cursor=`, `/v1/books?title=&author=&cursor=`, `/v1/artist?id=&cursor=`, `/v1/album?id=`, `/v1/track?id=`, `/v1/radio?id=&artist=&title=&artistId=&genre=&cursor=`.

* Mesmo esquema da app (`esquema.ts`); a função não guarda nem serve áudio, só metadados e os endereços das próprias fontes.
* Parâmetros validados antes de chamar as fontes (comprimentos, cursores, ids, géneros e estados de espírito conhecidos).
* Cache em Postgres com prazo por ponto: pesquisa e rádio 30 min, géneros e tops 1 h, álbuns e artistas 6 h, faixas e audiolivros 24 h.
* Limite de 120 pedidos por minuto por resumo SHA-256 do endereço; o endereço nunca é guardado. Com a base em baixo, a função responde sem cache e sem limite em vez de falhar.
* Chave do Jamendo só como variável da função (`JAMENDO_CLIENT_ID`), nunca no código.
* A app usa a função quando `EXPO_PUBLIC_NEON_CATALOGO_URL` está definido; se a função falhar, deixa-a de parte 5 minutos e chama as fontes directamente. Os feeds de podcast lêem-se sempre directamente.

### Migração (escrita, NÃO aplicada)

`db/neon/011_catalogo.sql`: esquema `catalogo`, tabelas `cache` e `rate` com RLS e sem políticas, funções `cache_get`, `cache_put`, `hit` e `prune` (security definer), papel `catalogo_rw` que só as pode executar, e `grant catalogo_rw to neondb_owner with set true, inherit false` (como a função diag). O número 010 ficou livre; a Família usa 012.

### Publicação, para aprovação do Rui

Nada disto foi feito. Passos propostos, no projecto Neon "FDAIE" (Postgres 18, eu-central-1), ramo principal:

1. Aplicar `db/neon/011_catalogo.sql`.
2. Empacotar num ficheiro: `npx esbuild db/neon/functions/catalogo/index.ts --bundle --platform=neutral --format=esm --target=es2022 --outfile=dist/catalogo/index.mjs`.
3. Publicar `dist/catalogo/index.mjs` como função `catalogo` (`neon functions deploy catalogo`), com `DATABASE_URL` injectado, `JAMENDO_CLIENT_ID` opcional e `CONTACT_URL` opcional.
4. Confirmar `GET /saude` e `GET /v1/search?q=kizomba`.
5. Pôr o endereço em `EXPO_PUBLIC_NEON_CATALOGO_URL` (variáveis do EAS) e gerar nova versão da Música.

## App Anime e manga

* Ficha: personagens principais e secundárias com a voz japonesa (Jikan `/anime/{id}/characters`) e serviços oficiais de streaming da Jikan (`/anime/{id}/streaming`) juntos aos do AniList; abrem dentro do NOTHING (`openInside`).
* Arquivo de temporadas desde 1990, com páginas (`temporadas`).
* Horário por dia da semana, com páginas (`horario`), ao lado do calendário de estreias por hora do AniList.
* Pesquisa completa com páginas (`pesquisa`).
* A Jikan aceita 3 pedidos por segundo e 60 por minuto: os pedidos são espaçados e uma recusa põe a fonte em pausa (`apps/anime/api.ts`).

## Letras

* Botão Letra no ecrã A tocar (só faixas com artista e título). Abre uma folha com a letra: com tempos, rola sozinha e marca a linha cantada; tocar numa linha salta para esse momento; depois de rolar à mão, espera 4 segundos antes de voltar a seguir a música. Sem tempos, mostra a letra simples com essa indicação.
* Fonte: LRCLIB (`https://lrclib.net/api/get` e, sem resultado, `/api/search`), pedida só quando a pessoa abre a folha; a cópia fica no telefone (useResource com `cacheUrl`) e serve sem rede.
* Lógica pura em `packages/services/musica/letras.ts` (LRC com várias etiquetas, desvio, etiquetas de palavra, linha activa por procura binária, limpeza do título, escolha do melhor resultado); pedido em `apps/musica/letraRede.ts`; folha em `apps/musica/letra.tsx`.
* Ideias do Void Player (MIT) e do PixelPlayer (GPL-3.0, só ideia). Código escrito de raiz, sem cópia.
* Ferramentas do FDAIE: `musica.letra.ver` (excerto e abrir o leitor) e `musica.temporizador.definir` (minutos ou fim da faixa, com desfazer).

## Testes

`__tests__/musica-catalogo.test.ts` (licenças, normalizadores, servidores com recurso, cursor, agregador com pedidos simulados, rádio, géneros), `__tests__/musica-transferencias.test.ts` (máquina de estados), `__tests__/catalogo-funcao.test.ts` (função com catálogo e cache simulados), `__tests__/anime-jikan.test.ts`, `__tests__/musica-letras.test.ts` (LRC, linha activa, pedido e escolha no LRCLIB).

## Falta confirmar no telefone

* Que cada fonte responde a partir de Angola (Audius com recurso, Internet Archive, ccMixter, LibriVox, Jamendo com chave) e a colecção `freemusicarchive` do Internet Archive.
* Transferência, pausa, retoma depois de fechar a app, e tocar sem rede com controlos no ecrã bloqueado.
* Exportar para a pasta Música (pedido de pasta do Android e cópia).
* Tipo de rede do Ponto para as transferências só em Wi-Fi.
* Rádio sem fim: a fila a crescer sozinha antes do fim.
