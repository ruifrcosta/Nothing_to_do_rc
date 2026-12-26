# NOTHING

O meu primeiro projecto open source, publicado com licença MIT.

Aplicação Android, iOS e Web que reúne num só lugar música, streaming, treino, leitura, Bíblia, mapas, notícias, motivação, chat, assistente, o catálogo completo de APIs públicas do repositório [public-apis/public-apis](https://github.com/public-apis/public-apis), e o tema Ponto para Samsung (fundos, ícones e widgets nativos).

> **Nome de trabalho.** "Nothing" é marca registada da Nothing Technology Limited. Publicar nas lojas com este nome e um estilo parecido pode dar conflito de marca. Alternativas sugeridas: PONTO, ÚNICO, ZERO.

## Índice
1. [Instalar no Samsung](#1-instalar-no-samsung)
2. [O que a app faz](#2-o-que-a-app-faz)
3. [Apps externas: detecção e instalação](#3-apps-externas-detecção-e-instalação)
4. [Fontes de dados](#4-fontes-de-dados)
5. [Configuração](#5-configuração)
6. [Gerar o APK](#6-gerar-o-apk) (inclui a compilação automática no GitHub)
7. [Desenvolvimento](#7-desenvolvimento)
8. [Arquitectura](#8-arquitectura)
9. [Acrescentar um módulo](#9-acrescentar-um-módulo)
10. [Chat e assistente com Supabase](#10-chat-e-assistente-com-supabase)
11. [Permissões e privacidade](#11-permissões-e-privacidade)
12. [Limites conhecidos](#12-limites-conhecidos)
13. [Resolução de problemas](#13-resolução-de-problemas)

---

## 1. Instalar no Samsung

1. Copie o ficheiro `.apk` para o telefone (cabo USB, Google Drive ou WhatsApp para si próprio).
2. Abra **Os Meus Ficheiros**, toque no APK.
3. Na primeira vez, o Android pede autorização: **Definições > Instalar apps desconhecidas > Os Meus Ficheiros > Permitir**. Volte e toque de novo no APK.
4. Se o Google Play Protect avisar que a app não é conhecida, toque em **Mais detalhes > Instalar mesmo assim**. O aviso aparece porque a app não vem da Play Store.
5. Abra o NOTHING. Na primeira utilização de Mapas ou do cartão do tempo, a app pede a localização; pode recusar e a app usa Luanda como referência.

Tudo o que está descrito na secção 2 fica instalado com o APK. Não há passos extra para activar os módulos.

## 2. O que a app faz

**Página inicial.** Relógio em pontos, pesquisa global, atalhos para os 12 módulos e cartões inteligentes: assistente com tarefas, tempo no local, versículo do dia, frase do dia, rádio a tocar, treino da semana, notícias e catálogo de APIs. A ordem dos atalhos e dos cartões segue os módulos que mais usa.

| Módulo | O que tem | Funciona sem internet |
|---|---|---|
| Assistente | Conversa com modelo de linguagem, lista de tarefas, comandos rápidos ("adicionar comprar pão", "tarefas", "concluir 1") | Comandos de tarefas sim; respostas inteligentes precisam da função do servidor (secção 10) |
| Música | Milhares de rádios por país (Angola, Portugal, Brasil) e género (kizomba, gospel, jazz, informação), pesquisa por nome, leitor que continua ao mudar de ecrã, música Creative Commons do Jamendo (opcional), atalho para o Spotify | Não |
| Streaming | Filmes de domínio público do Internet Archive com leitor de vídeo, séries com ficha e serviço oficial (TVmaze), canais de TV que transmitem em directo nos seus canais oficiais | Não |
| Treino | Três planos guiados com cronómetro e contagem de repetições, biblioteca de exercícios, sequência de dias, total de treinos e minutos, semana em pontos | Sim (planos e progresso) |
| Leitura | Livros de domínio público do Project Gutenberg com leitor paginado e marcador, recomendações pelo que leu, artigo da Wikipedia, textos clássicos offline (Camões, Pessoa) | Textos offline sim |
| Bíblia | Almeida Revista e Corrigida (1911), 66 livros, ir para referência ("João 3:16"), versículo do dia, três planos de leitura com progresso | Versículo do dia sim; capítulos já abertos ficam guardados |
| Mapas | Tempo actual, farmácias, hospitais, restaurantes, Multicaixa, combustível e supermercados perto de si, pesquisa de moradas, mini-mapa em pontos, navegação com Google Maps, Waze ou a app de mapas do telefone | Não |
| Notícias | Angola (com chave GNews), mundo, tecnologia e espaço; cada notícia abre no site de origem | Última versão guardada |
| Motivação | Frase do dia, outra frase, favoritas guardadas, desafio diário | Sim |
| Chat | Salas públicas em tempo real com nome à escolha | Não |
| APIs | As 2824 APIs do repositório public-apis em 51 categorias, pesquisa, filtros (sem chave, HTTPS, funciona no navegador), ficha de cada API, ligação à documentação, indicação das que o NOTHING já usa | Sim (instantâneo incluído, actualizado do GitHub uma vez por dia) |
| Tema Ponto | Fundos de bloqueio e início em matriz de pontos (escuro e claro), cinco widgets nativos (relógio, leitor de música, semana, bateria, pesquisa), botão Aplicar tudo que aplica os fundos e guia os passos que o Android obriga a confirmar, alerta quando falta o Lawnchair ou o Arcticons, fundo para o WhatsApp | Sim |

**Comum a todos os módulos:** modo claro, escuro ou automático (Definições), estados de carregamento, mensagem clara quando uma fonte falha com botão para repetir, e recurso à última versão guardada ou a conteúdo próprio da app.

## 3. Apps externas: detecção e instalação

Algumas funções abrem outra app. O NOTHING verifica primeiro se essa app está instalada:

| App | Usada em | Pacote Android |
|---|---|---|
| YouTube | Canais de TV em directo | com.google.android.youtube |
| Google Maps | Navegação | com.google.android.apps.maps |
| Waze | Navegação | com.waze |
| Spotify | Catálogo comercial de música | com.spotify.music |
| VLC | Rádios em formatos não suportados | org.videolan.vlc |
| Bíblia YouVersion | Outras traduções da Bíblia | com.sirma.mobile.bible.android |
| WhatsApp | Partilha | com.whatsapp |

- **Instalada:** abre directamente no conteúdo certo.
- **Não instalada:** aparece um alerta com três opções: **Instalar** (abre a página da app na Play Store, onde a instalação é confirmada por si), **Abrir página oficial** (no navegador) e, quando existe, **Usar alternativa no NOTHING** (por exemplo, OpenStreetMap em vez do Google Maps).
- O Android não permite que uma app instale outras da Play Store sem confirmação do utilizador. Por isso o NOTHING nunca simula uma instalação.
- Na versão Web o navegador não deixa saber o que está instalado; o alerta diz isso e oferece as mesmas opções.

A lista está em `src/core/externalApps.ts` e os pacotes em `plugins/withAndroidQueries.js` (obrigatório a partir do Android 11 para a detecção funcionar).

## 4. Fontes de dados

Todas escolhidas do catálogo public-apis. Detalhe de licenças, limites e verificação em [docs/APIS.md](docs/APIS.md).

| Fonte | Módulo | Chave |
|---|---|---|
| Radio Browser | Música | Não |
| Jamendo | Música | Sim, gratuita (opcional) |
| Internet Archive | Streaming | Não |
| TVmaze | Streaming | Não |
| wger | Treino | Não |
| Gutendex (Project Gutenberg) | Leitura | Não |
| Wikipedia | Leitura, Notícias | Não |
| bible-api.com | Bíblia | Não |
| Nominatim (OpenStreetMap) | Mapas | Não |
| Open-Meteo | Mapas, página inicial | Não |
| Hacker News | Notícias | Não |
| Spaceflight News | Notícias | Não |
| GNews | Notícias de Angola | Sim, gratuita (opcional) |
| ZenQuotes | Motivação | Não |
| public-apis (GitHub) | APIs | Não |

Regras seguidas: só conteúdo com licença ou de domínio público, nada de listas de streams sem autorização, atribuição visível em cada módulo e em **Definições > Fontes e licenças**, respeito pelos limites de pedidos (cache, espera de 600 ms na pesquisa global, 1 pedido por segundo no Nominatim).

## 5. Configuração

A app funciona sem configuração. Para activar as partes opcionais, copie `.env.example` para `.env` antes de gerar o APK:

| Variável | Para quê |
|---|---|
| `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY` | Chat (e autorização da função do assistente) |
| `EXPO_PUBLIC_ASSISTANT_URL` | Endereço da função `assistant` (secção 10) |
| `EXPO_PUBLIC_JAMENDO_CLIENT_ID` | Música Creative Commons |
| `EXPO_PUBLIC_GNEWS_KEY` | Notícias de Angola |
| `EXPO_PUBLIC_CONTACT_URL` | Identificação da app enviada ao Radio Browser, Nominatim e Wikipedia |

Os valores `EXPO_PUBLIC_*` ficam dentro do APK. Nunca coloque ali chaves secretas; a chave do modelo do assistente fica só no servidor.

## 6. Gerar o APK

Requisitos: Node 20 ou superior, e uma de duas opções.

**Compilação automática no GitHub.** Cada envio para `main` corre o workflow `Compilar APK` (`.github/workflows/build.yml`): gera o projecto Android e compila o APK de release. O ficheiro `nothing.apk` fica nos artefactos da execução, no separador Actions do repositório. É assinado com a chave de depuração do Expo: serve para instalar no telefone, não para a Play Store.

**Opção A: na nuvem com EAS (sem Android Studio)**
```
npm install
npx eas-cli@latest login
npx eas-cli@latest build -p android --profile preview
```
O perfil `preview` em `eas.json` gera um `.apk` para instalar directamente. O perfil `production` gera o `.aab` para a Play Store.

**Opção B: no computador (Android Studio e JDK 17 instalados)**
```
npm install
npx expo prebuild -p android
cd android
./gradlew assembleRelease
```
O APK fica em `android/app/build/outputs/apk/release/app-release.apk`. Para distribuir, configure uma chave de assinatura própria em `android/app/build.gradle`.

## 7. Desenvolvimento

```
npm install
npx expo start            # Expo Go ou build de desenvolvimento
npx expo start --web      # versão Web no navegador
npx tsc --noEmit          # verificação de tipos
npx expo export -p web    # versão Web estática em dist/
```
No Expo Go a detecção de apps externas não é fiável; use uma build de desenvolvimento (`npx expo run:android`) para testar essa parte.

## 8. Arquitectura

```
App.tsx                      fornecedores e ecrã actual
src/core/
  registry.ts                registo de módulos
  nav.tsx                    navegação em pilha (botão voltar do Android incluído)
  http.ts                    pedidos com tempo limite, nova tentativa e cache
  useResource.ts             estado uniforme: directo, última versão guardada, offline
  search.ts                  pesquisa global em paralelo
  player.tsx                 leitor de áudio único
  externalApps.ts            catálogo e detecção de apps externas
  theme.tsx                  tema claro e escuro
  usage.ts                   ordem personalizada pelos módulos mais usados
  preview.ts                 adaptador da pré-visualização web
src/ui/                      componentes e alerta de app em falta
src/modules/<módulo>/        um módulo por pasta
src/data/offline.ts          conteúdo próprio para quando não há rede
supabase/                    migração do chat e função do assistente
plugins/withAndroidQueries.js  pacotes e esquemas visíveis no Android 11+
```
Tecnologia: Expo SDK 58, React Native 0.88, TypeScript, expo-audio, expo-video, expo-location, AsyncStorage, Supabase JS. Identidade visual: monocromático com acento vermelho `#E5322D`, fonte de pontos DotoRedondo (SIL Open Font License).

### Tema Ponto

O ecrã **Tema Ponto** usa um módulo nativo local, `modules/ponto` (Kotlin), ligado pelo autolinking do Expo. Tem os cinco widgets (`AppWidgetProvider`), o serviço que lê a música em reprodução (`NotificationListenerService`) e as funções que o ecrã chama: aplicar fundos (`WallpaperManager`), pedir para fixar widgets (`requestPinAppWidget`), abrir a escolha do ecrã inicial e verificar pacotes instalados. No Android, a detecção de apps externas da secção 3 também passa por este módulo.

O que o Android obriga a confirmar no telefone: escolher o ecrã inicial, aplicar os ícones, adicionar cada widget e dar acesso às notificações para o leitor. Os fundos aplicam-se sem confirmação. Nada é instalado pela app: quando falta o Lawnchair ou o Arcticons, a app abre a Play Store ou a página oficial.

## 9. Acrescentar um módulo

1. Crie `src/modules/<nome>/index.tsx`.
2. Chame `registerModule({ id, title, glyph, tagline, screens: { index: Ecra }, HomeCard?, search?, sources })`.
3. Acrescente `import './<nome>';` em `src/modules/index.ts`.

O atalho, o cartão da página inicial, a pesquisa global e a lista de fontes passam a incluir o módulo sem mais alterações. Use `getJson` e `useResource` para pedidos, e `useExternalApp` para abrir outras apps.

## 10. Chat e assistente com Supabase

1. Crie um projecto Supabase (de preferência um de teste primeiro).
2. Em **Authentication > Providers**, active **Anonymous sign-ins**.
3. Aplique `supabase/migrations/20261226120000_chat.sql` (`supabase db push` ou SQL Editor). Cria perfis, salas Geral, Treino e Leitura, mensagens com RLS, limite de 5 mensagens por 10 segundos e Realtime.
4. Para o assistente: `supabase secrets set ANTHROPIC_API_KEY=...` e `supabase functions deploy assistant`.
5. Preencha as variáveis da secção 5 e gere o APK de novo.

## 11. Permissões e privacidade

- **Localização (só enquanto usa a app):** tempo e lugares próximos. Não é guardada.
- **Internet:** fontes de dados.
- Tarefas, progresso de treino e leitura, favoritos e preferências ficam só no telefone.
- O chat envia o nome escolhido e as mensagens para o Supabase configurado.
- O assistente envia a conversa e as tarefas pendentes para a função do servidor.

## 12. Limites conhecidos

- Open-Meteo e o servidor público do Nominatim são para uso não comercial e moderado. Para publicar nas lojas: plano pago ou servidores próprios (ver docs/APIS.md).
- ZenQuotes só funciona na app instalada (sem CORS na Web); na Web aparecem as frases próprias da app.
- A Wikipedia em português não tem feed de destaques; a app mostra um artigo ao acaso.
- A lista de canais de TV é curada à mão; confirme os endereços antes de publicar.
- Algumas fontes não foram testadas em directo durante o desenvolvimento por limitação de rede; estão marcadas em docs/APIS.md.
- O ícone da app deve ser revisto antes de publicar.

## 13. Resolução de problemas

| Problema | Solução |
|---|---|
| "Instalação bloqueada" ao abrir o APK | Permita "Instalar apps desconhecidas" para a app que abriu o ficheiro (secção 1) |
| Uma rádio não toca | Algumas estações estão em baixo ou usam formatos não suportados; experimente outra ou abra no VLC |
| "Fonte indisponível" | Sem internet ou a fonte está em baixo; toque em "Tentar de novo". Se houver versão guardada, a app mostra-a |
| O alerta diz que a app não está instalada, mas está | Gere o APK com o plugin `withAndroidQueries` activo (já está em app.json) e não teste no Expo Go |
| Mapas mostra Luanda em vez da sua posição | A permissão de localização foi recusada; active-a em Definições > Aplicações > NOTHING > Permissões |
| Chat diz "por configurar" | Falta a configuração do Supabase (secção 10) |
| Assistente diz que não está ligado | Falta `EXPO_PUBLIC_ASSISTANT_URL` (secção 10); os comandos de tarefas funcionam na mesma |

## Licença

Código publicado com a licença MIT: pode usar, alterar e distribuir, mantendo o aviso de direitos de autor. Ver [LICENSE](LICENSE). A fonte Doto segue a SIL Open Font License 1.1.
