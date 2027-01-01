# Matriz das APIs integradas no código

Data: 26/12/2026. Fonte: pesquisa dos endereços em src/ (constantes de base, getJson, getText e fetch). Complementa docs/APIS.md, que regista a verificação de cada fonte.

## Regras comuns (packages/core/http.ts e packages/core/useResource.ts)

- Tempo limite por pedido (20 s por omissão, 15 s na maioria das fontes, 25 s no Overpass).
- Uma nova tentativa em 429 e 5xx, com espera de 0,8 s a 1,6 s.
- Cache em memória e em disco (AsyncStorage, chave http:GET:endereço), 5 minutos por omissão; cada módulo define o seu tempo (coluna Cache). Cache 0 quer dizer sempre ao vivo.
- Sem rede, getCached devolve a última resposta guardada; useResource mostra a origem (directo, última versão guardada ou conteúdo offline do NOTHING).
- No Android, cada pedido leva User-Agent e Api-User-Agent próprios do NOTHING (pedido explícito da Wikimedia e do Radio Browser).
- Nenhuma chave está no código. As chaves opcionais (TMDB, Jamendo) são escritas pela pessoa nas Definições da app e guardadas no telefone. A GNews lê EXPO_PUBLIC_GNEWS_KEY, vazia por omissão.

Legenda da coluna Tipo: Metadados (fichas, listas, texto) ou Média (áudio, vídeo, imagem servidos pela fonte).

## Média: filmes, séries, música e rádio

| API | Onde no código | Para que serve | Chave | Limites | Licença e atribuição | Cache | Sem rede | Tipo |
|---|---|---|---|---|---|---|---|---|
| Internet Archive (advancedsearch, metadata, download) | streaming/sources.ts, reading/sources.ts, audio/index.tsx | Filmes, curtas, textos e audiolivros com licença livre | Não | Não publicado; uso moderado | Só itens com licenseurl de domínio público ou Creative Commons; licença mostrada em cada ficha | 1 h a 24 h | Última lista guardada | Metadados e Média |
| Wikimedia Commons (api.php) | streaming/sources.ts | Vídeos de domínio público e CC | Não | Política da Wikimedia: User-Agent identificado | Licença de cada ficheiro; atribuição na ficha | 1 h | Última lista guardada | Metadados e Média |
| NASA Image and Video Library (images-api.nasa.gov) | streaming/sources.ts | Vídeos da NASA | Não | Não publicado para esta API | Domínio público, com crédito à NASA | 1 h | Última lista guardada | Metadados e Média |
| TMDB (api.themoviedb.org/3, image.tmdb.org) | streaming/sources.ts | Tendências, novidades, pesquisa e onde ver | Opcional, escrita pela pessoa nas Definições | Limite indicativo do TMDB por endereço IP | Exige aviso "This product uses the TMDB API but is not endorsed or certified by TMDB" e logótipo | 1 h (0 ao testar a chave) | Última lista guardada; sem chave a secção não aparece | Metadados (cartazes como imagem) |
| TVmaze (api.tvmaze.com) | streaming/sources.ts | Séries, programação do dia | Não | Pelo menos 20 pedidos por 10 s | CC BY-SA, atribuição | 1 h a 24 h | Última lista guardada | Metadados |
| Blender Studio (studio.blender.org) | streaming/sources.ts | Lista fixa de filmes abertos | Não | Não aplicável (lista no código) | CC BY | Não aplicável | Lista no código | Média (abre o site oficial) |
| Radio Browser (all.api.radio-browser.info) | music/index.tsx | Estações de rádio | Não | Pede User-Agent e contagem de cliques | Dados em domínio público | 10 min (0 na contagem de clique) | Favoritos guardados | Metadados (o fluxo vem da estação) |
| Deezer (api.deezer.com) | audio/sources.ts | Tops, pesquisa, artistas e álbuns, amostras de 30 s | Não | 50 pedidos por 5 s (documentação Deezer) | Amostras com crédito; faixa completa só no serviço oficial | 10 min a 6 h | Última lista guardada | Metadados e Média (amostra) |
| Audius (api.audius.co e nós de descoberta) | audio/audius.ts | Faixas completas publicadas pelos artistas | Não | Não publicado; escolha de nó | Termos da Audius, crédito ao artista | 15 min | Última lista guardada | Metadados e Média |
| ccMixter (ccmixter.org/api/query) | audio/sources.ts | Música Creative Commons | Não | Não publicado | Licença CC de cada faixa | 6 h | Última lista guardada | Metadados e Média |
| Jamendo (api.jamendo.com/v3.0) | audio/sources.ts | Música Creative Commons | Opcional (client_id gratuito, escrito nas Definições) | Plano gratuito com limite mensal (termos Jamendo) | CC por faixa; uso comercial tem termos próprios | 10 min | Secção escondida sem chave | Metadados e Média |
| iTunes Search (itunes.apple.com/search) | audio/index.tsx | Pesquisa de podcasts | Não | Cerca de 20 pedidos por minuto (indicação Apple) | Termos da Apple; o áudio vem do feed do podcast | 6 h a 24 h | Podcasts guardados | Metadados |
| LibriVox (librivox.org/api) | reading/sources.ts, audio/index.tsx | Audiolivros de domínio público | Não | Não publicado | Domínio público | 6 h a 24 h | Última lista guardada | Metadados (áudio no Internet Archive) |

## Leitura e referência

| API | Onde no código | Para que serve | Chave | Limites | Licença e atribuição | Cache | Sem rede | Tipo |
|---|---|---|---|---|---|---|---|---|
| Gutendex (gutendex.com) | reading/index.tsx | Livros do Project Gutenberg | Não | A própria Gutendex recomenda servidor próprio em uso prolongado | Domínio público | 1 h a 24 h | Leituras offline do NOTHING (data/offline.ts) | Metadados e texto |
| Open Library (openlibrary.org) | reading/sources.ts | Fichas e capas | Não | Pede uso moderado e User-Agent | Dados CC0; capas com regras próprias | 6 h a 24 h | Última lista guardada | Metadados |
| Wikisource pt (pt.wikisource.org/w/api.php) | reading/sources.ts | Clássicos em português | Não | Política da Wikimedia | CC BY-SA para o site; textos em domínio público | 6 h a 24 h | Textos já abertos | Metadados e texto |
| Wikipedia pt (pt.wikipedia.org) | reading/index.tsx | Artigo ao acaso e resumos | Não | Política da Wikimedia | CC BY-SA, atribuição | 1 h | Última versão guardada | Metadados e texto |
| Standard Ebooks (feed Atom) | reading/sources.ts | Novidades em domínio público | Não | Não publicado | CC0 nas edições | 24 h | Última lista guardada | Metadados e texto |
| bible-api.com | bible/api.ts | Bíblia, tradução arc1911 | Não | 15 pedidos por 30 s | Domínio público (Almeida 1911) | 6 h a 7 dias | Versículo do dia offline | Texto |
| AniList (graphql.anilist.co) | anime/api.ts | Anime e manga | Não | 90 pedidos por minuto, com espaçamento no código | Termos AniList, atribuição | Cache própria do módulo | Última versão guardada | Metadados |
| Jikan (api.jikan.moe/v4) | anime/api.ts | Dados públicos do MyAnimeList | Não | 3 por segundo e 60 por minuto, com espaçamento no código | Termos Jikan e MyAnimeList | Cache própria do módulo | Última versão guardada | Metadados |
| Kitsu (kitsu.io/api/edge) | anime/api.ts | Fichas de anime | Não | Não publicado | Termos Kitsu | 6 h | Última versão guardada | Metadados |
| MangaDex (api.mangadex.org) | anime/api.ts | Fichas de manga | Não | Cerca de 5 pedidos por segundo, com espaçamento no código | Termos MangaDex, atribuição a grupos | 6 h | Última versão guardada | Metadados (capas como imagem) |
| Feeds RSS de notícias (O País, Notícias de Angola, RTP, Observador, Público, BBC Brasil) | news/index.tsx | Títulos e resumos | Não | Não aplicável | Direitos de cada órgão; a app mostra título, resumo e abre o artigo original | Cache do módulo | Última lista guardada | Metadados |
| public-apis (README no GitHub raw) | catalog/index.tsx | Catálogo de APIs | Não | Limite do raw.githubusercontent.com | MIT | Diária | Instantâneo snapshot.json na app | Metadados |

## Mapas, tempo e finanças

| API | Onde no código | Para que serve | Chave | Limites | Licença e atribuição | Cache | Sem rede | Tipo |
|---|---|---|---|---|---|---|---|---|
| Open-Meteo (api.open-meteo.com) | maps/weather.ts | Tempo actual e previsão | Não | Não comercial até 10 000 pedidos por dia | CC BY 4.0 | 30 min | Última previsão guardada | Metadados |
| Nominatim (nominatim.openstreetmap.org) | apps/mapas/rede.ts | Pesquisa de lugares e lugar num ponto (toque longo) | Não | 1 pedido por segundo (fila), sem pesquisa a cada letra | ODbL, atribuição OpenStreetMap | 60 min | Índice do pacote sem rede | Metadados |
| Photon (photon.komoot.io) | apps/mapas/rede.ts | Recurso quando o Nominatim falha | Não | Só pesquisas ocasionais, como pede o servidor | ODbL | 60 min | Índice do pacote sem rede | Metadados |
| Overpass (overpass-api.de) | apps/mapas/rede.ts, offlineStore.ts | Lugares por categoria, paragens, limite de velocidade, índice e grafo dos pacotes sem rede | Não | Quota por IP no servidor público; uso moderado | ODbL | 30 min a 6 h (os pacotes não passam pela cache) | Índice e grafo do pacote | Metadados |
| OSRM (router.project-osrm.org) | apps/mapas/compat.ts | Rota simples da ferramenta mapas.rota.calcular | Não | Servidor de demonstração, uso leve | ODbL nos dados, BSD no motor | 10 min | Sem percurso | Metadados |
| OSRM da FOSSGIS (routing.openstreetmap.de) | apps/mapas/rede.ts, packages/services/mapas/rotas.ts | Rotas de carro, a pé e de bicicleta com alternativas, passos, faixas e tabela de tempos | Não | Um pedido por segundo (fila), sem uso intensivo, agente identificado, atribuição | ODbL nos dados, BSD no motor | 10 min e rotas guardadas no telefone | Rota guardada ou rota no grafo do pacote | Metadados |
| OpenFreeMap (tiles.openfreemap.org) | apps/mapas/MapView.tsx, offlineStore.ts | Mosaicos vectoriais do mapa e pacotes sem rede | Não | Descargas sem rede até 3000 mosaicos e 50 MB por parte, 4 pedidos em paralelo, agente próprio, cada parte por um toque | OpenMapTiles e OpenStreetMap, atribuição no mapa | Cache da WebView e pacotes SQLite | Pacotes descarregados | Média (mosaicos) |
| NASA GIBS (gibs.earthdata.nasa.gov) | packages/services/mapas/fontes.ts | Satélite global Blue Marble (nível 8) | Não | Sem limite publicado | Dados abertos da NASA, com menção | Cache da WebView | Sem satélite | Média (imagens) |
| EOX Sentinel-2 cloudless (tiles.maps.eox.at) | packages/services/mapas/fontes.ts | Satélite de 10 m, opcional | Não | Só uso não comercial | CC BY-NC-SA 4.0; uso comercial pede licença da EOX | Cache da WebView | Sem satélite | Média (imagens) |
| Mapzen Terrain Tiles (s3.amazonaws.com/elevation-tiles-prod) | apps/mapas/MapView.tsx | Altitude para o relevo sombreado | Não | Registo de Dados Abertos da AWS | Atribuição das fontes (SRTM, GMTED, ETOPO1 e outras) | Cache da WebView | Sem relevo | Média (imagens) |
| Função mapas da Neon (EXPO_PUBLIC_NEON_MAPAS_URL) | apps/mapas/multidaoRede.ts, db/neon/functions/mapas | Trânsito da multidão e relatos (por publicar) | Sessão só para a quota | 20 lotes, 30 relatos e 100 votos por dia | Dados próprios, sem identidade | 1 a 5 min | Amostras e relatos ficam no telefone | Metadados |
| ExchangeRate-API aberta (open.er-api.com) | wallet/store.ts | Câmbio com kwanza | Não | Actualização diária; uso razoável | Atribuição pedida pela fonte | 12 h (guardado em wallet:rates) | Últimas taxas guardadas, marcadas como antigas | Metadados |
| Frankfurter (api.frankfurter.app) | wallet/store.ts | Recurso para EUR, USD, BRL e outras, sem kwanza | Não | Sem limite publicado | Dados do Banco Central Europeu | 12 h | Últimas taxas guardadas | Metadados |
| free-exercise-db (raw.githubusercontent.com/yuhonas) | workout/biblioteca.tsx, workout/sessao.tsx | Exercícios e imagens | Não | Limite do raw.githubusercontent.com | Unlicense nos JSON; imagens sem garantia de domínio público | 30 dias | Biblioteca guardada | Metadados e imagem |

## Serviços do próprio NOTHING

| API | Onde no código | Para que serve | Chave | Limites | Licença e atribuição | Cache | Sem rede | Tipo |
|---|---|---|---|---|---|---|---|---|
| GitHub Releases (api.github.com) | core/system.ts | Ver se há versão nova | Não | 60 pedidos por hora por IP sem autenticação | Não aplicável | 0 | Aviso não aparece | Metadados |
| Hugging Face (huggingface.co/.../resolve/main) | core/llm.ts | Descarga dos modelos GGUF do FDAIE | Não | Limite de descarga anónima | Licença de cada modelo mostrada antes da descarga (Apache-2.0, MIT, Llama 3.2, Gemma, Qwen Research) | Ficheiro guardado no telefone | O modelo já descarregado corre sem rede | Ficheiro de modelo |
| Neon Auth e Data API | chat/neon.ts, core/env.ts | Conversas entre pessoas | Não no código: JWT por pessoa e RLS | Plano do projecto Neon | Não aplicável | Sem cache | Mensagens ficam na caixa de saída e seguem quando volta a rede | Metadados |

## Pontos por confirmar

- Os limites de Deezer, iTunes, AniList, Jikan, MangaDex e GitHub vêm da documentação de cada fonte e não foram reconfirmados nesta sessão; os de TVmaze, bible-api, Open-Meteo e Nominatim estão confirmados em docs/APIS.md.
- Limites publicados de Internet Archive, Audius, ccMixter, Kitsu, LibriVox e OpenFreeMap.
- Termos comerciais de Open-Meteo, Nominatim público, Jamendo e Gutendex antes de distribuição nas lojas.
- O aviso e o logótipo do TMDB têm de aparecer quando a chave está activa.
