# NOTHING

App pessoal com música, streaming, treino, leitura, Bíblia, mapas, notícias, motivação, chat e assistente, para Android, iOS e Web (Expo).

> Nome de trabalho. "Nothing" é marca registada da Nothing Technology. Antes de publicar nas lojas, escolher outro nome.

## Arrancar
```
npm install
cp .env.example .env    # opcional: chat, assistente, Jamendo, GNews
npx expo start          # Expo Go para experimentar; dev build para todas as funções nativas
npx expo start --web    # versão Web local
```
A detecção de apps instaladas (Linking.canOpenURL) precisa de uma build de desenvolvimento ou de produção (`npx expo prebuild` ou EAS Build), porque usa as declarações de app.json e do plugin plugins/withAndroidQueries.js.

## Estrutura
- `App.tsx`: fornecedores (tema, leitor, navegação, apps externas) e o ecrã actual.
- `src/core`: tema claro e escuro, navegação, HTTP com cache, estados de carregamento, registo de módulos, pesquisa global, leitor de áudio, catálogo de apps externas.
- `src/ui`: componentes (cartões, listas, estados, capas em pontos) e o alerta de app em falta.
- `src/modules/<módulo>`: um módulo por pasta. Para criar um novo: copiar uma pasta, mudar o `registerModule` e acrescentar uma linha em `src/modules/index.ts`.
- `src/data/offline.ts`: conteúdo próprio quando as fontes falham.
- `supabase/migrations`: esquema e políticas RLS do chat.
- `supabase/functions/assistant`: função que liga o assistente a um modelo de linguagem com a chave no servidor.
- `docs/APIS.md`: fontes, licenças, limites e estado de verificação.

## Apps externas
Quando uma função precisa de outra app (YouTube, Google Maps, Waze, Spotify, VLC, YouVersion, WhatsApp), o NOTHING verifica se está instalada. Se estiver, abre. Se não estiver, mostra um alerta com três saídas: instalar na loja oficial, abrir a página oficial ou usar a alternativa interna. Na Web o navegador não deixa confirmar, e o alerta diz isso. Nada é instalado pela app.

## Pré-visualização web
`npx expo export -p web` gera `dist/`. A pré-visualização publicada como página Claude bloqueia pedidos a outros servidores, por isso aí as fontes em directo aparecem como conteúdo offline; o assistente e o chat usam capacidades próprias dessa página (src/core/preview.ts).
