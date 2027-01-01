# NOTHING: notas para agentes

- Expo SDK 58 (React Native 0.88), TypeScript. Sem Expo Router de propósito: a navegação é uma pilha própria (packages/core/nav.tsx), porque a pré-visualização web corre numa página sem rotas por caminho.
- Monorepo (docs/ARQUITECTURA.md): apps NOTHING em apps/<nome> (pacote @nothing/app-<nome>, versão própria), importadas em launcher/apps.ts. Camadas: native, core, ui, services, apps, launcher. Uma app nunca importa outra; entre pacotes usar @nothing/<pacote>/<ficheiro>. __tests__/arquitectura.test.ts verifica.
- Apps NOTHING em apps/<nome> compilam também sozinhas (NOTHING_APP=<nome>, metro.config.js troca launcher/shell por solo/shell). Abrir um módulo de outra app só com hasModule; verificar com `node scripts/verificar-autonomas.mjs`.
- No launcher, cada app autónoma abre numa tarefa própria do Android (docs/APPS-REAIS.md, plugins/withAppTasks.js): abrir apps só com go(), que decide a tarefa; "tarefa": false no package.json deixa uma app dentro do launcher.
- Pedidos HTTP só por packages/core/http.ts (tempo limite, nova tentativa, cache) e estados por packages/core/useResource.ts (directo, cache, offline).
- Comparar texto sem acentos só com packages/core/texto.ts (fold, foldTrim); nada de cópias locais.
- Acções das apps para o agente: ferramenta em apps/<nome>/tools.ts e, para pedidos comuns, uma intenção em packages/services/agente/intencao.ts (corre sem modelo). Números da app: registerMetric (o agente responde com dados.metrica.ler). Ver docs/AGENTE.md. Código morto: node scripts/codigo-morto.mjs.
- Apps externas só por useExternalApp (packages/services/ExternalAppSheet.tsx). Nunca simular instalação.
- Instalar pacotes com `npx expo install <pacote>`. Verificar com `npx tsc --noEmit` e `npx expo export -p web`.
- Nenhuma chave secreta no código. Variáveis em .env.example.
- Interface só pelo sistema de desenho (`@nothing/ui/componentes`, docs/COMPONENTES.md): cores do tema, letra do tema, espaços na escala de 4, confirmações com `alerta`, avisos com `aviso`, interruptores com `SwitchRow`. `node scripts/ui-auditoria.mjs` (também no jest) falha com cores, letras e espaços escritos à mão.
- Escrita da interface: português de Angola, ortografia anterior ao Acordo de 1990, sem travessões.
- Aspecto (tema, cor, letra, fundo, ícones, widgets, disposição, teclado, centro): só pelo Personalizar (launcher/personalizar, lógica pura em packages/core/personalizar, docs/PERSONALIZAR.md). Letra: papéis em packages/core/temas/letra.ts e tokens.ts; a letra FDAIE (assets/fonts/Propria-*) constrói-se com `scripts/letra-fdaie/construir.py` e regista-se com `node scripts/letra-propria.mjs`. Motivos da marca FDE/AI (três barras, mira, cantos, barra activa) só por `@nothing/ui/marca` (docs/os/IDENTIDADE-FDAIE.md).
- Círculo FDAIE (identidade dos aparelhos, emparelhamento Noise, registo do círculo, épocas, recuperação): só em packages/circle, com primitivas só em packages/circle/primitives.ts (noble e scure, nunca escritas à mão). Protocolo, decisões e limites em docs/ecosystem/ (em inglês). Testes com vectores publicados em __tests__/circle-*.test.ts; sem os pacotes instalados ficam saltados com o comando de instalação.
