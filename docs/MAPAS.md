# Mapas 2.0

Versão 2.0.0 da app Mapas (apps/mapas, módulo `maps`, pacote Android com.osam.nothing.mapas). Documento de 01/01/2027.

## O que é, e o que não é

Mapa aberto com pesquisa, rotas inteligentes, navegação por voz, mapas sem rede, relatos na estrada e trânsito da multidão, tudo com dados abertos e sem chaves.

Limites ditos com franqueza, na app e aqui:

- **Imagem e trânsito.** O que torna o Google Maps e o Waze fortes são as imagens aéreas próprias e o trânsito de milhões de telefones. Aqui há dados do OpenStreetMap, imagens abertas (NASA a 500 m por píxel, EOX a 10 m por píxel, esta só para uso não comercial) e o trânsito de quem partilhar a velocidade, sem identidade. Até haver muitas pessoas a partilhar, o tempo de viagem usa um perfil de trânsito estimado à mão para Luanda.
- **Pormenor máximo.** O mapa amplia até ao nível 24 (cerca de 1 cm por píxel no equador; 2 cm em Luanda ao nível 23). Os mosaicos vectoriais do OpenFreeMap vão até ao nível 14, que já traz todas as linhas do OpenStreetMap; acima disso as linhas ampliam-se sem perder nitidez. Acima do nível 17 aparece no topo o nível, a escala de um píxel e, quando é o caso, "Pormenor máximo disponível".
- **Angola no OpenStreetMap.** A qualidade depende do que está mapeado: em muitos bairros faltam nomes de ruas, números e limites de velocidade.

## Arquitectura

```
apps/mapas/
  index.tsx          ecrã do mapa (pesquisa, categorias, folha, lugar, planeador), ecrã offline, registo do módulo
  MapView.tsx        motor da WebView: OpenLayers embutido, Canvas 2D, estilo da marca, camadas, mosaicos sem rede
  MapaNativo.tsx     motor nativo MapLibre (edifícios 3D), atrás de EXPO_PUBLIC_MAPAS_MOTOR=nativo
  rede.ts            Nominatim, Photon, Overpass, OSRM da FOSSGIS, Valhalla próprio; filas de 1 pedido/s
  estado.ts          preferências, guardados com listas, relatos, amostras por enviar, rotas guardadas
  offlineStore.ts    pacotes sem rede em SQLite, índice de pesquisa e grafo em JSON
  multidaoRede.ts    cliente da função mapas da Neon
  compat.ts          funções da versão 1 (osrm simples, nominatim)
  config.ts          EXPO_PUBLIC_VALHALLA_URL, EXPO_PUBLIC_NEON_MAPAS_URL, EXPO_PUBLIC_MAPAS_MOTOR
  ecras/             Rotas, Navegacao, Offline, Folhas (camadas, relatar, relato), comum (símbolos)
  tools.ts           ferramentas do FDAIE
packages/services/mapas/     lógica pura, sem React (testada em __tests__/mapas-servicos.test.ts)
  geo.ts grafo.ts grafoOsm.ts tsp.ts eta.ts navegacao.ts rotas.ts velocidade.ts offline.ts
  pesquisaLocal.ts multidao.ts transportes.ts fontes.ts estilo.ts base64.ts vectores.json
py/mapas/                    algoritmos em Python 3.11+ (biblioteca padrão), testes e exportação
db/neon/014_mapas.sql        esquema do trânsito e dos relatos (NÃO APLICADO)
db/neon/functions/mapas/     função mapas (NÃO PUBLICADA)
```

Dependências entre camadas: apps/mapas importa services, ui, core e native; packages/services/mapas só importa core (texto). Nenhuma outra app importa os Mapas.

## Motor e fontes do mapa

| Fonte | Uso | Nível máximo | Licença e termos (lidos a 01/01/2027) |
|---|---|---|---|
| OpenFreeMap (tiles.openfreemap.org/planet) | Mosaicos vectoriais, esquema OpenMapTiles | 14 (dados), ampliação até 24 | Sem chave. Descargas sem rede: até 3000 mosaicos e 50 MB por descarga, até 4 pedidos em paralelo, agente próprio, cada parte iniciada pela pessoa (openfreemap.org/tos). Atribuição OpenMapTiles e OpenStreetMap |
| NASA GIBS, Blue Marble | Satélite global sem nuvens | 8 (500 m por píxel) | Dados abertos da NASA; pede menção dos serviços GIBS |
| EOX Sentinel-2 cloudless 2023 | Satélite de 10 m, opcional | 14 | CC BY-NC-SA 4.0 só para uso não comercial; uso comercial pede licença da EOX. Se a distribuição da app contar como comercial, desligar em fontes.ts ou licenciar |
| Mapzen Terrain Tiles (AWS) | Altitude para o relevo | 15 | Dados abertos com atribuição das fontes |
| Esri World Imagery | Não usado | | Os termos pedem subscrição ArcGIS e proíbem recolher e guardar mosaicos |
| Protomaps (compilações diárias) | Não usado | | Desaconselham ligar a app directamente às compilações; recomendam copiar para armazenamento próprio |

Os endereços de GIBS, EOX e Terrarium seguem o formato publicado por cada serviço mas não foram abertos daqui (rede fechada a esses servidores neste ambiente): confirmar no telefone.

**Motor da WebView (por omissão).** OpenLayers 10.11 e ol-mapbox-style 13.12 embutidos (vendor/openlayers.ts, BSD-2-Clause), Canvas 2D e sem WebGL. O WebGL dentro da WebView fechou a app em alguns telefones, por isso o MapLibre GL JS não entra. O estilo é gerado em estilo.ts a partir das cores do tema: preto e osso, linhas finas, nomes em `name:pt` com recurso a `name_int` e `name`, e o vermelho guardado para a rota e o lugar escolhido. Tema escuro é o modo nocturno. Por cima do satélite desenha-se uma segunda camada só com as vias e os nomes. O relevo é sombreado na própria página a partir da altitude.

**Motor nativo (desligado).** `@maplibre/maplibre-react-native` 11.5.3 (MIT, só a nova arquitectura, Expo 54 ou mais recente, confirmado no Context7 e no registo npm). Traz edifícios em 3D (`fill-extrusion` com `render_height`) e inclinação. Está em MapaNativo.tsx com `require` opcional: sem o pacote instalado, usa o motor da WebView. Para ligar, com a aprovação do Rui:

1. `npx expo install @maplibre/maplibre-react-native` (versão 11.5.3 ou seguinte da linha 11);
2. em app.json, `plugins`: `"@maplibre/maplibre-react-native"`;
3. `.env`: `EXPO_PUBLIC_MAPAS_MOTOR=nativo`;
4. experimentar no Samsung com Android 16 e no Huawei antes de passar a omissão.

## Rotas

- **Motor:** OSRM da FOSSGIS (routed-car, routed-foot, routed-bike), um pedido por segundo, agente identificado. Até 3 alternativas (só com partida e destino), passos, faixas e polilinha de precisão 6. As alternativas quase iguais saem; ficam nomes como Mais rápida e Mais curta.
- **Evitar:** portagens, auto-estradas e ferries pelo parâmetro `exclude` do OSRM; se o servidor recusar, a app repete sem ele e diz que não aplicou. Terra batida só com um Valhalla próprio (`EXPO_PUBLIC_VALHALLA_URL`, `exclude_unpaved`). Valhalla e GraphHopper públicos não são usados: não confirmámos os termos para apps (a página da FOSSGIS bloqueou a leitura automática; a GraphHopper pede chave).
- **Várias paragens:** até 8; ordem optimizada com vizinho mais próximo e 2-opt sobre a tabela de tempos do OSRM, ou a distância em linha recta sem rede.
- **Hora de partida:** agora, daqui a 30 min, 1 h ou amanhã às 8:00. O tempo de carro passa pelo perfil de velocidades por classe de estrada e hora da semana (eta.ts): o perfil por omissão é uma estimativa escrita à mão, marcada `fonte: 'omissao'`; o perfil medido virá da agregação da multidão.
- **Navegação:** GPS a cada segundo, instruções em português, voz pelo módulo Ponto (`speakAsync`, pt-PT), avisos a distâncias que dependem da velocidade, faixas quando o OSRM as dá, limite de velocidade do OpenStreetMap (Overpass, a cada 250 m; zonas implícitas só quando o valor é conhecido, Angola fica sem número até haver fonte), aviso de excesso com vibração, novo cálculo depois de 3 leituras fora da rota e 10 s desde o último, relatos à frente, partilha da hora de chegada pela folha de partilha do sistema.
- **Transportes públicos:** não encontrámos um GTFS aberto confirmado para Luanda (Transitland e Mobility Database). A app mostra as paragens de autocarro, candongueiro, comboio e barco do OpenStreetMap perto da partida e do destino, as linhas que lá passam e os minutos a pé.
- **Sem rede:** rota guardada (30 últimas) ou rota calculada no telefone com o grafo do pacote (A* bidireccional), sem instruções curva a curva.

## Mapas sem rede

Zonas sugeridas (Luanda, Grande Luanda, Kilamba, Benguela e Lobito, Huambo, Lubango, Cabinda, Malanje, Angola vista geral) e a zona visível. As caixas das províncias não entram porque não temos limites confirmados depois da divisão administrativa de 2024. Antes de descarregar: tamanho estimado, número de partes e aviso de espaço. Cada parte respeita os limites do OpenFreeMap e começa com um toque. Os mosaicos ficam em `mapas-<id>.db` (SQLite); em zonas até cerca de 0,25 graus quadrados junta-se o índice de pesquisa (lugares e moradas do Overpass) e, até 0,09, o grafo de estradas para rotas. A página do mapa pede cada mosaico à app antes de ir à rede.

## Multidão, com consentimento primeiro

- **Velocidade:** desligada por omissão; liga-se nas Camadas, depois de uma explicação. Só durante a navegação. Cada amostra leva o troço (hash FNV-1a de uma célula de cerca de 25 m e do sector do rumo), a hora da semana, a velocidade arredondada a 5 km/h e a chave H(token do dia, troço). O token do dia é aleatório, fica no telefone e muda à meia-noite: o servidor conta pessoas distintas por troço sem juntar troços da mesma pessoa. Os primeiros e os últimos 300 m de cada viagem não saem. Envio em lotes baralhados. Desligar apaga o que está por enviar.
- **Agregação:** mediana por troço e hora com pelo menos 5 chaves distintas (k-anonimato), igual em multidao.ts, py/mapas/mapas/transito.py e na vista `mapas.transito`.
- **Relatos:** acidente, trânsito parado, obra, buraco, inundação, controlo de trânsito (palavra neutra; não há relato de "polícia") e perigo. Posição arredondada a 4 casas (cerca de 10 m), validade por tipo, confirmar prolonga, dois votos contra a mais retiram. Sem servidor ficam no telefone.
- **Servidor (por aprovar):** db/neon/014_mapas.sql e db/neon/functions/mapas. Escrever pede sessão só para a quota diária, guardada como H(sal do dia, tipo, conta) e apagada ao fim de 2 dias; os dados nunca levam a conta. Amostras apagadas ao fim de 56 dias. Variável secreta `MAPAS_SAL` na consola da Neon.

## Algoritmos em Python (py/mapas)

Python 3.11 ou mais recente, só biblioteca padrão (pytest e osmium opcionais, em requirements.txt).

| Módulo | O quê |
|---|---|
| geo.py | haversine, rumo, projecção num segmento, polilinhas |
| osm.py | grafo a partir do JSON do Overpass ou de um PBF (osmium): sentidos únicos, velocidades por classe ou maxspeed, carro e a pé |
| rotas.py | Dijkstra, A* com haversine, A* bidireccional com potenciais médios |
| ch.py | hierarquias de contracção simples (ordem por diferença de arestas, testemunhas limitadas, consulta a subir) |
| tsp.py | vizinho mais próximo e 2-opt com pontas fixas |
| eta.py | perfis por classe e hora da semana, tempo por troços e a partir da duração livre |
| mapmatch.py | correspondência de traços GPS com HMM e Viterbi (Newson e Krumm, simplificado) |
| transito.py, privacidade.py | agregação com k-anonimato, perfil medido, hash dos troços |
| exportar.py | `grafo`, `perfil` e `vectores` (ficheiro de teste partilhado com o TypeScript) |

```
cd py/mapas
python3 -m unittest discover -s testes        # 18 testes
python3 -m mapas.exportar vectores             # actualiza packages/services/mapas/vectores.json
python3 -m mapas.exportar grafo --entrada extracto.json --modo carro --saida grafo.json
```

`dados/amostra_overpass.json` é uma amostra pequena feita à mão (não é um extracto real). O TypeScript constrói o mesmo grafo da mesma amostra e dá os mesmos custos (Dijkstra, A*, A* bidireccional, igual à contracção), a mesma ordem de paragens, os mesmos hashes, limites e agregação.

## Ferramentas do FDAIE

`mapas.local.procurar`, `mapas.rota.calcular`, `mapas.guardados.ver`, `mapas.lugar.guardar` (ids da versão 1) e as novas `mapas.rota.planear` (alternativas, evitar, hora de partida), `mapas.offline.pacotes` (zonas guardadas e estimativa; a descarga fica para a pessoa) e `mapas.relato.criar` (com Desfazer).

## Configuração a juntar ao .env.example

```
# Mapas (docs/MAPAS.md). Vazios: a app usa só os serviços públicos e guarda relatos e amostras no telefone.
EXPO_PUBLIC_VALHALLA_URL=
EXPO_PUBLIC_NEON_MAPAS_URL=
EXPO_PUBLIC_MAPAS_MOTOR=
```

## O que falta experimentar no telefone

Voz e GPS em navegação real; mosaicos sem rede servidos à WebView; relevo e satélite (endereços não abertos daqui); desempenho do OpenLayers acima do nível 20 em telefones fracos; motor nativo quando for instalado; manter o ecrã ligado durante a navegação (pede `expo-keep-awake` 58.0.4, não instalado).
