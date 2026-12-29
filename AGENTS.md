# NOTHING: notas para agentes

- Expo SDK 58 (React Native 0.88), TypeScript. Sem Expo Router de propósito: a navegação é uma pilha própria (packages/core/nav.tsx), porque a pré-visualização web corre numa página sem rotas por caminho.
- Monorepo (docs/ARQUITECTURA.md): apps NOTHING em apps/<nome> (pacote @nothing/app-<nome>, versão própria), importadas em launcher/apps.ts. Camadas: native, core, ui, services, apps, launcher. Uma app nunca importa outra; entre pacotes usar @nothing/<pacote>/<ficheiro>. __tests__/arquitectura.test.ts verifica.
- Apps NOTHING em apps/<nome> compilam também sozinhas (NOTHING_APP=<nome>, metro.config.js troca launcher/shell por solo/shell). Abrir um módulo de outra app só com hasModule; verificar com `node scripts/verificar-autonomas.mjs`.
- Pedidos HTTP só por packages/core/http.ts (tempo limite, nova tentativa, cache) e estados por packages/core/useResource.ts (directo, cache, offline).
- Apps externas só por useExternalApp (packages/services/ExternalAppSheet.tsx). Nunca simular instalação.
- Instalar pacotes com `npx expo install <pacote>`. Verificar com `npx tsc --noEmit` e `npx expo export -p web`.
- Nenhuma chave secreta no código. Variáveis em .env.example.
- Escrita da interface: português de Angola, ortografia anterior ao Acordo de 1990, sem travessões.
