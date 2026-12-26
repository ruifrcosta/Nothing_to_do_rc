# NOTHING: notas para agentes

- Expo SDK 58 (React Native 0.88), TypeScript. Sem Expo Router de propósito: a navegação é uma pilha própria (src/core/nav.tsx), porque a pré-visualização web corre numa página sem rotas por caminho.
- Módulos em src/modules/<nome>/index.tsx, registados com registerModule e importados em src/modules/index.ts.
- Pedidos HTTP só por src/core/http.ts (tempo limite, nova tentativa, cache) e estados por src/core/useResource.ts (directo, cache, offline).
- Apps externas só por useExternalApp (src/ui/ExternalAppSheet.tsx). Nunca simular instalação.
- Instalar pacotes com `npx expo install <pacote>`. Verificar com `npx tsc --noEmit` e `npx expo export -p web`.
- Nenhuma chave secreta no código. Variáveis em .env.example.
- Escrita da interface: português de Angola, ortografia anterior ao Acordo de 1990, sem travessões.
