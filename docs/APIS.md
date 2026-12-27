# Fontes de dados do NOTHING

Escolhidas a partir do catálogo public-apis/public-apis e confirmadas na página de cada fonte a 26/12/2026, salvo indicação.

| Módulo | Fonte | Chave | Licença e limites | Estado da verificação |
|---|---|---|---|---|
| Música | Radio Browser | Não | Dados das estações em domínio público; pede User-Agent próprio e contagem de cliques | Confirmado na página |
| Música | Jamendo | client_id gratuito (opcional) | Faixas Creative Commons; ver termos de uso comercial | Confirmar antes de activar |
| Streaming | Internet Archive | Não | Só itens com licenseurl de domínio público ou Creative Commons | Pesquisa testada (7669 filmes com licença de domínio público) |
| Streaming | TVmaze | Não | CC BY-SA, atribuição; pelo menos 20 pedidos por 10 s | Confirmado na página |
| Streaming | Canais de TV | Não aplicável | Lista curada de canais que transmitem nos seus sites e canais oficiais; o NOTHING só abre a página oficial | Confirmar cada endereço antes de publicar |
| Treino | wger | Não para leitura | Textos CC BY-SA | Por confirmar (o site bloqueia leitores automáticos) |
| Leitura | Gutendex (Project Gutenberg) | Não | Livros de domínio público; a própria Gutendex recomenda servidor próprio para uso prolongado | Confirmado na página |
| Leitura | Wikipedia REST (pt) | Não | CC BY-SA; identificar a app no cabeçalho | O feed de destaques não existe em português; a app usa artigo ao acaso |
| Bíblia | bible-api.com | Não | Tradução arc1911 (Almeida Revista e Corrigida, Lisboa 1911), domínio público; 15 pedidos por 30 s; CORS activo | Confirmado e testado (a tradução "almeida" foi retirada em Nov 2026) |
| Mapas | Nominatim (OpenStreetMap) | Não | ODbL, atribuição; servidor público com 1 pedido por segundo e sem pesquisa a cada letra | Política a reconfirmar; servidor próprio ou fornecedor pago em produção |
| Mapas | Open-Meteo | Não | Não comercial até 10 000 pedidos por dia; CC BY 4.0; comercial exige plano | Confirmado na página |
| Notícias | Wikipedia (destaques, inglês) | Não | CC BY-SA | Por testar em directo |
| Notícias | Hacker News (Firebase) | Não | API oficial pública | Por testar em directo |
| Notícias | Spaceflight News v4 | Não | Termos não indicados na página inicial | Confirmar termos |
| Notícias | GNews (opcional) | Sim, gratuita | Plano de programador com limite diário; a chave EXPO_PUBLIC fica visível na app, passar por função no servidor antes de publicar | Confirmar termos |
| Motivação | ZenQuotes | Não | 5 pedidos por 30 s; atribuição obrigatória; sem CORS no plano gratuito (por isso só no nativo) | Confirmado na página |
| APIs | public-apis/public-apis (README no GitHub) | Não | Licença MIT; instantâneo de 2824 APIs na app, actualizado uma vez por dia | Instantâneo gerado a 26/12/2026 |
| Chat | Supabase (projecto próprio) | Chave pública anon | Auth anónima, RLS e Realtime | Migração pronta, não aplicada |
| Assistente | Modelo de linguagem via Edge Function | Segredo no servidor | Custo por utilização do fornecedor do modelo | Função pronta, não publicada |

## Regras aplicadas no código
- Pedidos com tempo limite, uma nova tentativa em 429 e 5xx, cache em memória e em disco (packages/core/http.ts).
- Cada ecrã mostra a origem dos dados: directo, última versão guardada ou conteúdo offline do NOTHING (packages/core/useResource.ts).
- Pesquisa global com espera de 600 ms e Nominatim limitado a 1 pedido por segundo.
- Atribuições visíveis no fundo de cada módulo e em Definições, Fontes e licenças.

## Para uso comercial
Open-Meteo e o servidor público do Nominatim não servem para uso comercial em escala. Antes de publicar nas lojas: plano pago do Open-Meteo ou servidor próprio, Nominatim próprio ou fornecedor de geocodificação pago, e servidor próprio da Gutendex.
