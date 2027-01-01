# Dependency map (Phase 0 audit)

Audit date 2027-01-01, commit `7343b4f`. The graph was computed by a Node script kept outside the repository (`/tmp/auditscripts/graph.mjs`) that parses every `import`, `export ... from`, `import()` and `require()` in 684 TypeScript and JavaScript files under `apps/`, `packages/`, `launcher/`, `modules/ponto/`, `solo/`, `App.tsx` and `index.ts`, and resolves `@nothing/*` to the workspace folders. All 684 files resolved; no unresolved internal import. Type-only imports are kept for the area graph and dropped for cycle detection.

See also [INVENTORY](INVENTORY.md) and [REPOSITORY-PLAN](REPOSITORY-PLAN.md).

## 1. Areas and sizes

| Area | Files | Lines |
|---|---|---|
| `launcher` | 107 | 20 970 |
| `packages/services` | 146 | 22 894 |
| `packages/core` | 58 | 10 488 |
| `packages/ui` | 44 | 3 654 |
| `packages/native` | 14 | 42 |
| `modules/ponto` (TS bridge only) | 14 | 1 308 |
| `apps/*` (27) | 298 | 58 884 (chat 9 017, saude 8 883, treino 4 986, musica 3 290, mapas 3 250, academia 3 106, the rest under 2 300 each) |
| `solo`, root | 3 | 453 |
| Kotlin in `modules/ponto/android` | 105 | 24 182 |
| Kotlin in `watch/` | 16 | 1 448 |

## 2. Area graph

Edge labels are the number of import statements.

```mermaid
graph LR
  root[App.tsx and index.ts] --> launcher
  root --> core[packages/core]
  root --> services[packages/services]
  root --> ui[packages/ui]
  root --> native[packages/native]
  solo[solo/shell.tsx] --> services
  solo --> core
  launcher -->|258| core
  launcher -->|188| services
  launcher -->|106| ui
  launcher -->|40| native
  launcher -->|60 in total, 1 to 8 per app| apps[apps/* 27]
  apps -->|core, services, ui, native| core
  apps --> services
  apps --> ui
  apps --> native
  services -->|145| core
  services -->|36| ui
  services -->|25| native
  ui -->|48| core
  ui -->|2| native
  core -->|16| native
  native -->|14| ponto[modules/ponto]
```

Layering rules checked:

| Rule | Result |
|---|---|
| An app imports `launcher/` | 0 imports |
| An app imports another app | 0 imports |
| A package imports `launcher/` or an app | 0 imports |
| Area level cycles (assets excluded) | none |
| `packages/native` imports anything but `modules/ponto` | no |

The launcher is the only consumer of all 27 apps (it registers them). Apps depend only on the four packages, which is why every app can be built alone (`NOTHING_APP`). `__tests__/arquitectura.test.ts` enforces the same layer rules in every CI run (`verificar.yml`), and `scripts/verificar-autonomas.mjs` checks standalone import closure.

## 3. File level cycles (runtime imports)

| Cycle | Risk |
|---|---|
| `apps/agenda/tools.ts` and `apps/agenda/index.tsx` | Low; tool registration imports the module file |
| `apps/radio/tools.ts` and `apps/radio/index.tsx` | Low; same pattern |
| `launcher/home/ecra/adicionar.tsx` and `launcher/home/widgets.tsx` | Medium; UI modules that import each other can see `undefined` at module init |
| `launcher/home/config.ts`, `launcher/home/profiles.tsx`, `launcher/system.ts` | Medium; `system.ts` also hosts the updater, so a cycle here touches update code paths |

## 4. Largest files and files with many responsibilities

| File | Lines | Internal imports | Imported by | Observation |
|---|---|---|---|---|
| `launcher/apps/assistant/index.tsx` | 1346 | 46 | 2 | Agent chat UI, confirmation cards, voice, model state, history in one file |
| `apps/chat/conversa.tsx` | 1343 | 32 | 1 | Conversation UI plus send planning, key acceptance, outbox, attachments, summaries |
| `packages/services/central.tsx` | 1215 | 10 | 4 | Notification centre UI and state |
| `launcher/screens.tsx` | 1145 | 55 | 1 | Settings, setup, performance, diagnostics screens together |
| `apps/streaming/index.tsx` | 1062 | 22 | 1 | All screens of the app |
| `launcher/home/drawer.tsx` | 840 | 21 | 3 | Drawer UI and categorisation glue |
| `packages/core/learn.ts` | 796 | 3 | 9 | Learning and ranking signals for search and suggestions |
| `apps/navegador/index.tsx` | 728 | 17 | 1 | |
| `apps/mapas/index.tsx` | 727 | 38 | 1 | |
| `apps/saude/hub/logic.ts` | 708 | 1 | 5 | Pure logic, tested |
| `packages/core/llm.ts` | 585 | 2 | 26 | Model catalogue, device assessment, download, load, chat; 26 importers make it a hotspot |
| `packages/core/player.tsx` | 538 | 2 | 25 | Media player shared by many apps |

Candidates to split first: `conversa.tsx` (separate send planning into a pure module, it is security relevant), `llm.ts` (catalogue and download versus runtime, to prepare a single inference interface, see [GAPS](GAPS.md#4-distributed-ai)), `launcher/screens.tsx`.

## 5. Duplicated logic candidates

| Logic | Copies | Recommendation |
|---|---|---|
| Base64, UTF-8, HMAC-SHA-512, HKDF-SHA-512, sender key chain | `apps/chat/crypto.ts`, `apps/chat/kdf.ts`, `apps/chat/senderkeys.ts`, `packages/services/familia/cripto.ts` (the Família header says it copies the Conversas scheme because apps cannot import apps) | One `packages/crypto` (or `@fdaie/crypto`) with the test vectors already in `conversas-cripto` and `familia-cripto`; first step of the crypto foundation in [GAPS](GAPS.md#1-crypto-foundation) |
| Geographic distance | `packages/services/familia/geo.ts`, `packages/services/mapas/geo.ts` | Keep one in `packages/services/mapas/geo.ts` |
| Text folding (accents) | `packages/services/agente/intencao.ts`, `apps/academia/logica/ronda.ts` and others | `packages/core/texto.ts` already exists; route to it |
| Tasks and reminders | Agenda, Tarefas, and the agent's task tools | Product decision open in `docs/REVISAO-APPS.md` ("uma só lista de tarefas") |
| Alarms | Relógio and `com.android.alarm.permission.SET_ALARM` path in the launcher | Same open decision ("alarmes só pelo Relógio") |
| Update discovery | `launcher/system.ts` (launcher, `releases/latest`) and `packages/services/net/releases.ts` (apps, first page only) | One release index client with pagination |

## 6. Unused exports and files (best effort)

From the repository's own scanner `scripts/codigo-morto.mjs` (run read only): 0 orphan files; 821 exports not used outside their own file; 48 exports not used anywhere. By area: `packages/services` 11, `packages/core` 9, `packages/ui` 8, `apps/academia` 6, `apps/chat` 5, `apps/mapas` 4, `launcher` 4, `apps/treino` 1. Examples: `apps/chat/kdf.ts` `equalBytes`, `packages/core/http.ts` `getCached` and `getJsonFrom`, `packages/core/wallpaper.ts` `pickWallpaper`, `reapplyLock`, `packages/services/musica/catalogo.ts` `catalogoRemoto`. The scanner matches names as text, so the true number may be higher.

Dead or dormant paths found by reading:

- `apps/mapas/MapaNativo.tsx:21` requires `@maplibre/maplibre-react-native`, which is not in `package.json` nor in `node_modules`; guarded by `MOTOR_NATIVO`, so it never loads today.
- `@supabase/supabase-js` is a runtime dependency with no remaining caller beyond `packages/core/env.ts` variables; `supabase/` holds one old migration.
- `EXPO_PUBLIC_ASSISTANT_URL` in `.env.example` has no reader.

## 7. External dependencies

Direct dependencies from the root `package.json` with the version installed in `node_modules` and the licence in each package's own `package.json`. Workspace packages (`packages/*`, `apps/*`) declare no dependencies of their own: everything is hoisted from the root, which matters for any repository split. `expo-asset` is imported by `launcher` and `packages/core` without being declared (it arrives through `expo`).

| Package | Range | Installed | Licence | Used by |
|---|---|---|---|---|
| expo | ~58.1.5 | 58.1.5 | MIT | root, launcher, native |
| react-native | 0.88.2 | 0.88.2 | MIT | 33 areas |
| react, react-dom | 19.3.0 | 19.3.0 | MIT | all |
| react-native-web | ~0.21.4 | 0.21.4 | MIT | web preview |
| react-native-webview | 14.0.1 | 14.0.1 | MIT | correio, mapas, navegador, pdf, services |
| react-native-safe-area-context | ~5.11.1 | 5.11.1 | MIT | 7 areas |
| @react-native-async-storage/async-storage | 2.2.0 | 2.2.0 | MIT | core, services, launcher |
| expo-sqlite | ~58.0.20 | 58.0.20 | MIT | core, mapas |
| expo-file-system | ~58.0.18 | 58.0.18 | MIT | 12 areas |
| expo-audio, expo-video | ~58.0.12, ~58.0.14 | 58.0.12, 58.0.14 | MIT | chat, ficheiros, streaming, core, services |
| expo-location | ~58.0.24 | 58.0.24 | MIT | familia, mapas, services |
| expo-calendar | ~58.0.8 | 58.0.8 | MIT | agenda, anime, saude, tarefas, launcher |
| expo-notifications | ~58.1.12 | 58.1.12 | MIT | chat, saude, treino, services |
| expo-image-picker, expo-document-picker | ~58.0.10, ~58.0.5 | 58.0.10, 58.0.5 | MIT | chat, saude, pdf, core, services |
| expo-blur, expo-haptics, expo-font, expo-constants, expo-linking, expo-status-bar, expo-web-browser, expo-build-properties, @expo/metro-runtime | ~58 | 58.x | MIT | various |
| llama.rn | 0.13.1 | 0.13.1 | MIT (bundles llama.cpp, MIT) | core |
| tweetnacl | 1.0.3 | 1.0.3 | Unlicense | chat, services/familia |
| @neon/realtime | ^0.3.1 | 0.3.1 | Apache-2.0 | chat |
| @supabase/supabase-js | ^2.121.0 | 2.121.0 | MIT | legacy |
| ol, ol-mapbox-style (dev, vendored into `apps/mapas/vendor/openlayers.ts`) | 10.11.0, 13.12.0 | same | BSD-2-Clause | mapas (shipped as a string bundle) |
| jest, jest-expo, typescript, @types/* (dev) | | 30.5.2, 58.0.18, 6.0.3 | MIT, Apache-2.0 | tests |

Transitive packages in `node_modules` (1138 with a name and version): MIT 958, ISC 90, BSD-3-Clause 34, BlueOak-1.0.0 16, Apache-2.0 11, BSD-2-Clause 11, MPL-2.0 3 (`lightningcss` and its binaries, build time only), Unlicense 3, 0BSD 2, Python-2.0 1, CC-BY-4.0 1, others 7. No GPL-only or AGPL package.

Native and other dependencies:

| Dependency | Version | Licence | Where |
|---|---|---|---|
| `com.sun.mail:android-mail`, `android-activation` | 1.6.7 | EPL-2.0 or GPL-2.0 with Classpath Exception | `modules/ponto/android/build.gradle:32-33` (repacked into one jar) |
| `androidx.health.connect:connect-client` | 1.1.0 | Apache-2.0 | module |
| `com.google.android.gms:play-services-wearable`, `-nearby`, `-base` | 19.0.0, 19.3.0, 18.5.0 | Android SDK licence (proprietary) | module, watch |
| Wear Compose, Tiles, ProtoLayout, Complications, coroutines, Guava | see `watch/gradle/libs.versions.toml` | Apache-2.0 | watch |
| CameraX | flavour `camerax` | Apache-2.0 | module |
| pdf.js (`pdfjs-dist`, loaded at run time from jsDelivr) | pinned by `PDFJS_VERSION` in `apps/pdf/viewer.ts` | Apache-2.0 | pdf |
| GGUF models | see `packages/core/llm.ts` | Apache-2.0, MIT, Gemma Terms, Llama 3.2 Community, Qwen Research (non-commercial) | downloaded by the user |
| Python `py/mapas` | standard library; optional `pytest` 8.3.4, `osmium` 4.0.2 | MIT, BSD-2 | tests and tooling |

## 8. Licence obligations

| Obligation | Current state | Action |
|---|---|---|
| MIT, BSD, ISC, Apache-2.0 notices must accompany binary distributions | `THIRD_PARTY_NOTICES.md` covers only FSRS weights, Glicko-2 and two hash functions. Apps list names and licences in "Fontes e licenças" (for example OpenLayers in `apps/mapas/index.tsx:713`, JavaMail in `apps/correio/index.tsx:473`, llama.cpp in `apps/saude/calorias/index.tsx:216`) but do not ship licence texts. | Generate a notices file from `node_modules` and the Gradle dependency report at build time and show it in Settings. |
| EPL-2.0 (JavaMail) | The build removes `META-INF/LICENSE.md` and `NOTICE.md` from the jar (`modules/ponto/android/build.gradle:41`) to avoid a merge clash. | Keep one copy of both files in the app's assets or notices screen. |
| BSD-2-Clause (OpenLayers vendored) | Vendored minified bundle; copyright line must be reproduced in the distribution. | Include the OpenLayers licence text with the notices. |
| Apache-2.0 NOTICE files (Neon Realtime, AndroidX, pdf.js) | Not collected. | Same notices generation. |
| Google Play services (proprietary) | Present in the default build; excludes the default flavour from the F-Droid main repository. A "free flavour" is described in `docs/DISTRIBUICAO-LOJAS.md`. | Keep the free flavour as the F-Droid target. |
| Model licences | Terms shown before download for non Apache or MIT models (`llm.ts`, field `terms`). Qwen2.5 3B and the Qwen2.5-VL 3B vision model are non-commercial. | Do not default to non-commercial models in any paid or commercial distribution. |
| Project licence | MIT, "Copyright (c) 2026 Rui Costa" (`LICENSE`) | If the code moves to an organisation FDAIE, decide the copyright holder (person or OSAM) before the first org release. |
