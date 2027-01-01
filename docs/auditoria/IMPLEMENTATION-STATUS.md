# Implementation status (Phase 0 audit)

| Field | Value |
|---|---|
| Audit date | 2027-01-01 |
| Commit | `7343b4f77481f9cd8dd2f39a3846f0e356004d1d` (main, "Revisão da experiência e Mapas 2.1 com procura de produtos e preços") |
| Method | Source reading, automated tests run once, type check, import graph (script outside the repo), GitHub releases and Actions runs read through the REST API, release APKs downloaded and inspected (signing certificate and merged manifest) |
| Toolchain used | Node 22.24.0, npm 10.9.9, Jest 30.5.2 (jest-expo 58), TypeScript 6.0.3, Python 3.13.18, androguard 4.1.4 (temporary venv), OpenSSL |
| Not done | No device or emulator run, no Neon query (server state is taken from file headers and `docs/DADOS.md`, `docs/ESTADO.md`, `db/neon/004_pg18_migracao.md`), Kotlin JVM checks in `scripts/kotlin/` not run, Gradle not run |

Related documents: [README](README.md), [INVENTORY](INVENTORY.md), [DEPENDENCY-MAP](DEPENDENCY-MAP.md), [REPOSITORY-PLAN](REPOSITORY-PLAN.md), [GAPS](GAPS.md).

**Update after the audit (same day, on top of `ac74a3e`, not yet released):** the defects C1 (partly), H1, H2, H3, M1, M2, M3, M4 (partly), M5, M9 and M10 were addressed in code. Cells below marked "Fixed after the audit" describe the new state; the rest of the document is the state at `7343b4f`. Evidence and what still needs a phone or Rui: [section 14](#14-fixes-after-the-audit). Nothing below has been verified on hardware and no new APK has been published.

## 1. Status scale

| Status | Meaning in this audit |
|---|---|
| VERIFIED_IMPLEMENTED | Automated tests in this repository exercise the code and pass at this commit. Applies to the logic that the tests reach, never to UI or native behaviour on a device. |
| IMPLEMENTED_UNVERIFIED | Code exists and compiles (type check or CI build), but no automated test exercises it, or only its pure helpers are tested. |
| PARTIALLY_IMPLEMENTED | Part of the described feature exists; another part is missing or waits for a server step. |
| DOCUMENTED_ONLY | Described in `docs/`, no code. |
| PLANNED | Named as a target or roadmap item, no code and no detailed design. |
| BROKEN | Code exists and the released artifact does not do what the code or docs say. |
| BLOCKED | Code exists and cannot work until an external step is taken (migration, secret, account). |
| NOT_APPLICABLE | The question does not apply. |

"Hardware" column: "not verified on hardware" unless a document records an actual device run. The only device observation recorded in the repository is that a Huawei Mate 60 ALN-AL00 (HarmonyOS 4.2, China) does not allow a third-party home screen (`docs/HUAWEI.md`, line 81). No test plan from `docs/AUDITORIA.md` section 7, `docs/HUAWEI.md` or `docs/ECRAS-E-ACEITACAO.md` has recorded results.

## 2. Test evidence (run at this commit)

| Command | Result |
|---|---|
| `npm test -- --ci --json --outputFile=/tmp/jest.json` | 133 suites, 2125 tests, 0 failed, 0 skipped, 31 s |
| `python3 -m unittest discover -s testes` (in `py/mapas`) | 23 tests, OK |
| `npx tsc --noEmit -p .` | exit 0, no errors |
| `node scripts/codigo-morto.mjs --json` (repo script, read only) | 0 orphan files, 821 exports unused outside their file, 48 unused anywhere |

Jest only looks in `__tests__/` (`jest.config.js`) and the setup mocks native modules: every test is pure logic. There are no UI, integration, emulator or instrumented tests. `docs/ESTADO.md` still states 127 suites and 2067 tests; that count is out of date.

## 3. Launcher and release pipeline

| Area | Source | Tests (pass) | Status | Notes |
|---|---|---|---|---|
| Release signing | `plugins/withReleaseSigning.js`, `.github/workflows/build.yml`, `apps-nothing.yml`, `watch.yml` | none on artifacts; after the audit `actualizacoes` checks the warnings | **BROKEN** (Fixed after the audit, partly: without the four secrets each job summary shows a warning and the release notes start with "Compilação de teste, assinada com a chave de depuração."; CI still does not fail. The key itself is Rui's step, `docs/DISTRIBUICAO.md`.) | All 29 APKs inspected (27 apps, launcher `v1.0.48`, `watch-v1.0.0`) are signed with the public Android debug certificate, SHA-1 `5E:8F:16:06:2E:A3:CD:2C:4A:0D:54:78:76:BA:A6:F3:8C:AB:F6:25`, subject `CN=Android Debug`. The plugin silently falls back to `signingConfigs.debug` when `NOTHING_KEYSTORE` is unset. Fix is Rui's step (create the key, add the four secrets). |
| Standalone app manifest stripping | `plugins/withSolo.js`, `plugins/permissoes.js` | `familia-manifesto`, `relogio-app`, `centro-proprio`, `adblock`, `fundo-animado`, `store`, `apps-reais`, `icones`; after the audit `permissoes-apps` (runs the real `expo prebuild` for Bíblia, Conversas, Saúde, Rádio and the launcher in a temporary copy) | **BROKEN** at `7343b4f`; Fixed after the audit (VERIFIED_IMPLEMENTED for the generated app manifest, not for a Gradle-merged APK): a per-module map gives each standalone app only the permissions and components its modules use and writes `tools:node="remove"` for every other managed permission. | Tests call `soloManifest()` on a synthetic manifest and pass. The real merged manifests of all 27 released app APKs still declare 11 `android.permission.health.*` permissions, `READ_CALENDAR`, `WRITE_CALENDAR`, `ACCESS_FINE_LOCATION`, Bluetooth scan, advertise and connect, `NEARBY_WIFI_DEVICES`, `ACTIVITY_RECOGNITION`, `SCHEDULE_EXACT_ALARM`, `REQUEST_IGNORE_BATTERY_OPTIMIZATIONS`. Cause: health permissions are filtered from the app manifest before Gradle merges the library manifest of `modules/ponto`, and no `tools:node="remove"` is emitted for them; calendar, location and Bluetooth are not in any drop list. Evidence table in [INVENTORY](INVENTORY.md#3-permissions-in-the-released-apks). |
| Play channel manifest | `plugins/withPlayPolicy.js` | covered by plugin suites | IMPLEMENTED_UNVERIFIED | No Play build has been published; same merge caveat as above applies. |
| Self-update of the launcher | `launcher/system.ts:116-132`, `modules/ponto/.../Updater.kt:56-104` | `launcher-sistema`, `distribuicao`; after the audit `actualizacoes` | VERIFIED_IMPLEMENTED (logic). Fixed after the audit: SHA-256 is required (GitHub `digest`, else the release's `SHA256SUMS`); without it the JS refuses to install and `Updater.kt` refuses to download (`sem-resumo`). Repository owner and name in `packages/core/repos.ts`, mirrored in `Updater.SOURCES`. | SHA-256 from the GitHub asset `digest` is checked only when present (`Updater.kt:57`, `expected` may be null). The hash and the APK come from the same release, so it protects transport, not origin. URL and asset name (`nothing.apk`) are hard-coded to `ruifrcosta/Nothing_to_do_rc`. |
| App updates from the Store | `packages/services/net/releases.ts:20-45`, `Store.kt:558` | `store` (18); after the audit `actualizacoes` | VERIFIED_IMPLEMENTED (logic). Fixed after the audit: all release pages are read (`releasesRede.ts`, up to 20 pages of 100), `SHA256SUMS` fills a missing digest, downloads accepted only from `RELEASE_SOURCES`. | Reads only the first page (`per_page=100`). The repository has 210 releases; an app whose newest tag falls beyond the 100 newest releases will stop receiving update notices. Today all 27 apps are on page 1 because all were released on 2026-12-30 to 2027-01-01. Latent defect. |
| Home screen, widgets, layouts, stacks | `launcher/home/*`, `launcher/home/widgetRegistry.ts` | `ecra-inicial`, `ecra-inicial-disposicoes`, `ecra-inicial-pilhas`, `gaveta-categorias`, `lista`, `personalizar`, `temas`, `gerador-ligar` (8 suites, 136 tests) | VERIFIED_IMPLEMENTED (logic) | `widgetRegistry.ts` is pure (no React Native import). Drag, resize and 60 fps are not verified on hardware. |
| Drawer (categories, A to Z) | `launcher/home/drawer.tsx`, `packages/core/launcher.ts` | `gaveta-categorias` | VERIFIED_IMPLEMENTED (logic) | Not verified on hardware. |
| Agent screens and proactive agents | `launcher/apps/assistant/index.tsx` (1346 lines), `launcher/agentes/*`, `launcher/agentico/*` | `agente*`, `launcher-agentico`, `assistente`, `learn` | VERIFIED_IMPLEMENTED (logic) | See section 6. |
| Generated widgets (screen on demand) | `launcher/gerador/*` | `gerador-ligar` (7) | VERIFIED_IMPLEMENTED (logic) | See section 7. |
| Personalise, themes, wallpapers | `launcher/personalizar`, `packages/core/temas`, `packages/core/fundos` | 9 theme suites, 270 tests | VERIFIED_IMPLEMENTED (logic) | 300 ms preview target not measured on a phone (`docs/PERSONALIZAR.md`). |
| Safe mode, shade, system colours | `launcher/safeMode.tsx`, `shade.ts`, `systemColors.ts` | `launcher-sistema`, `temas-catalogo` | VERIFIED_IMPLEMENTED (logic) | |
| Own notification centre | `launcher/centroProprio.tsx`, `packages/services/centro`, `CentroService` (accessibility) | `centro-proprio` (19) | IMPLEMENTED_UNVERIFIED | Accessibility service; removed from the Play channel. |
| Data layer and self-analysis | `launcher/dados`, `packages/services/dados` | 5 suites, 189 tests | VERIFIED_IMPLEMENTED (logic) | Server analysis blocked on migration 007. |
| Ad blocking (local DNS VPN) | `launcher/adblock`, `AdBlockVpnService` | `adblock` (24) | IMPLEMENTED_UNVERIFIED | Filter logic tested; VPN service not. |
| Keyboard (IME) | `KeyboardModule`, `KeyboardService` | `teclado` | IMPLEMENTED_UNVERIFIED | |
| Recents, tasks per app | `launcher/recents.tsx`, `AppTasksModule` | `apps-reais` (22) | IMPLEMENTED_UNVERIFIED | |
| Sync settings screen | `launcher/syncSettings.tsx` | none | IMPLEMENTED_UNVERIFIED | |

## 4. Apps (27)

Tests column: suites that import the app's own code, then the number of tests in those suites (a suite shared by several apps, such as `apps-b`, is counted for each). Release: tag for the version in `apps/<app>/package.json`, read from the GitHub API at 13:40 and 13:47 UTC. No app has been verified on hardware.

| App | Tests (suites, tests) | Logic | Overall | Backend blocker | Production readiness |
|---|---|---|---|---|---|
| academia | 2, 48 (+4 handler tests in `academia-funcao`) | VERIFIED_IMPLEMENTED | PARTIALLY_IMPLEMENTED | Rankings need `013_academia.sql` and function `academia`, both not applied or published | Not ready: debug key, extra permissions, rankings computable by a modified client (`docs/ACADEMIA.md`) |
| agenda | 2, 50 | VERIFIED_IMPLEMENTED | IMPLEMENTED_UNVERIFIED | none | Not ready: debug key, extra permissions |
| anime | 1, 5 | VERIFIED_IMPLEMENTED | IMPLEMENTED_UNVERIFIED | none (public APIs) | Not ready: debug key, extra permissions |
| biblia | 2, 19 | VERIFIED_IMPLEMENTED | IMPLEMENTED_UNVERIFIED | none | Not ready: debug key, extra permissions (Health Connect, calendar, location in a Bible reader) |
| carteira | 3, 55 | VERIFIED_IMPLEMENTED | IMPLEMENTED_UNVERIFIED | optional sync (002, applied) | Not ready: debug key, extra permissions |
| catalogo | 1, 27 | VERIFIED_IMPLEMENTED | IMPLEMENTED_UNVERIFIED | none | Not ready |
| chat (Conversas) | 17, 160 | VERIFIED_IMPLEMENTED (crypto and protocol logic) | **PARTIALLY_IMPLEMENTED** / BLOCKED | 006, 008, 009 not applied; `chatmedia` not published | Not ready. Store text claims end-to-end encryption with forward secrecy, but without migration 006 the client runs in state `off-server` and sends plaintext (section 8) |
| correio | 2, 43 | VERIFIED_IMPLEMENTED (parsers) | IMPLEMENTED_UNVERIFIED | none (user IMAP/SMTP) | Not ready |
| estudo | 2, 52 | VERIFIED_IMPLEMENTED | IMPLEMENTED_UNVERIFIED | none | Not ready |
| familia | 0 direct; 8 suites, 59 tests in `packages/services/familia` + `familia-manifesto` | VERIFIED_IMPLEMENTED (service logic) | **BLOCKED** | `012_familia.sql` not applied: the app shows "O servidor ainda não tem a Família" | Not ready; background location, usage stats and an accessibility service need Play policy declarations |
| ficheiros | 2, 41 | VERIFIED_IMPLEMENTED (logic) | IMPLEMENTED_UNVERIFIED | none | Not ready |
| leitura | 2, 24 | VERIFIED_IMPLEMENTED | IMPLEMENTED_UNVERIFIED | none | Not ready |
| mapas | 3, 13 (+64 tests in `packages/services/mapas`, 4 in `mapas-funcao`, 23 Python) | VERIFIED_IMPLEMENTED | PARTIALLY_IMPLEMENTED | Community reports, traffic and prices need 014, 015 and functions `mapas`, `precos` | Not ready; depends on public demo servers with usage limits (Nominatim, OSRM demo, Overpass) |
| motivacao | 2, 15 | VERIFIED_IMPLEMENTED | IMPLEMENTED_UNVERIFIED | none | Not ready |
| musica | 1, 18 (+56 in `packages/services/musica`) | VERIFIED_IMPLEMENTED | PARTIALLY_IMPLEMENTED | `011_catalogo.sql` and function `catalogo` not published; the app calls sources directly | Not ready |
| navegador | 1, 2 | thin | IMPLEMENTED_UNVERIFIED | none | Not ready |
| notas | 2, 51 | VERIFIED_IMPLEMENTED | IMPLEMENTED_UNVERIFIED | optional sync | Not ready |
| noticias | 2, 37 | VERIFIED_IMPLEMENTED | IMPLEMENTED_UNVERIFIED | none; GNews key ships in the bundle as `EXPO_PUBLIC_GNEWS_KEY` | Not ready |
| pdf | 3, 44 | VERIFIED_IMPLEMENTED | IMPLEMENTED_UNVERIFIED | none; viewer loads pdf.js from `cdn.jsdelivr.net` at run time (`apps/pdf/viewer.ts:10`) | Not ready |
| radio | 2, 23 | VERIFIED_IMPLEMENTED | IMPLEMENTED_UNVERIFIED | none | Not ready |
| relogio | 2, 55 | VERIFIED_IMPLEMENTED (logic) | IMPLEMENTED_UNVERIFIED | none | Not ready; exact alarms depend on OEM battery policy, untested on hardware |
| saude | 8, 219 | VERIFIED_IMPLEMENTED | IMPLEMENTED_UNVERIFIED | optional sync | Not ready; Health Connect declaration needed for Play |
| som | 1, 7 | VERIFIED_IMPLEMENTED | IMPLEMENTED_UNVERIFIED | none | Not ready |
| store | 2, 22 | VERIFIED_IMPLEMENTED | IMPLEMENTED_UNVERIFIED | GitHub releases API | Not ready; standalone build drops `REQUEST_INSTALL_PACKAGES`, so it cannot install by itself |
| streaming | 2, 31 | VERIFIED_IMPLEMENTED | IMPLEMENTED_UNVERIFIED | none | Not ready |
| tarefas | 4, 81 | VERIFIED_IMPLEMENTED | IMPLEMENTED_UNVERIFIED | optional sync | Not ready |
| treino | 4, 63 | VERIFIED_IMPLEMENTED | IMPLEMENTED_UNVERIFIED | optional sync | Not ready |

## 5. Shared packages

| Area | Source | Tests | Status | Notes |
|---|---|---|---|---|
| `packages/core` (58 files, 10 488 lines) | navigation, storage, SQLite, theme, http, errors, telemetry, llm, search, learn | 30+ suites map here | VERIFIED_IMPLEMENTED (logic) | No declared dependencies in `packages/core/package.json` (all resolved by hoisting). |
| `packages/core/schema.ts` | table specs, `decideMerge`, `nextCursor`, `toRemoteRow` | `basedados` (21) | VERIFIED_IMPLEMENTED | Merge is whole-row last writer wins on device wall clock (line 302). |
| `packages/core/navState.ts` | per-app stacks, pure | `nav` (15) | VERIFIED_IMPLEMENTED | Routes are serialisable (useful for continuity later). |
| `packages/core/telemetry.ts` | queue (500 events), consent, batch send to Neon function `diag` | `telemetria` (19), `launcher-sistema` | VERIFIED_IMPLEMENTED (logic) | Sends only after consent (`diag:consent`). Server side: `005` applied, `007` not. |
| `packages/core/llm.ts` + `docs/RUNTIMES-IA.md` | llama.rn, 12 GGUF models from Hugging Face | `agente-conversa`, `agente-intencao` (mocked); after the audit `modelos-integridade` | IMPLEMENTED_UNVERIFIED. Fixed after the audit, partly: downloads come from a fixed commit and are kept only if the native SHA-256 (`fileSha256`) matches the catalogue or the Hugging Face LFS hash; older files are checked once before loading. The catalogue `packages/core/modelos-resumos.json` is still empty (this session could not reach huggingface.co); fill it with `scripts/modelos-resumos.mjs` or the workflow `modelos.yml`. | Inference not tested (native). Download integrity: size at least 99 % of expected, no hash, mutable `resolve/main` URL (lines 47, 324). Tokens per second on the Mate 60 listed as "to confirm" in `docs/RUNTIMES-IA.md` section "Pontos por confirmar". |
| `packages/ui` (44 files) | components, icons, motion | 9 suites | VERIFIED_IMPLEMENTED (logic) | |
| `packages/native` (14 files, 42 lines) | thin re-exports of `modules/ponto/*.ts` | via mocks | IMPLEMENTED_UNVERIFIED | |
| `packages/services` (146 files, 22 894 lines) | agent, generator, family, maps, music, sync, data, setup | 40+ suites | VERIFIED_IMPLEMENTED (logic) except `sync.ts` network path | |
| `packages/services/sync.ts` | push dirty rows then pull by cursor, every 15 min, Wi-Fi only by default, off by default | `treino-dados` (4), `basedados` (merge rule) | IMPLEMENTED_UNVERIFIED | Push and pull against the server are not tested. No end-to-end encryption: server stores `data` jsonb in clear, protected by RLS (`db/neon/002_sync.sql`). |
| `packages/services/agente` (router `intencao.ts`, `planner.ts`, runtime `runtime.ts`, tools `tools.ts`, policy `policy.ts`, taint `taint.ts`, memory `memoria.ts`, index `indice.ts`) | 22 files, 3050 lines | 15 suites, 302 tests (includes a 150-request evaluation with a 97 % pass bar) | VERIFIED_IMPLEMENTED (logic) | See section 6. |
| `packages/services/gerador` + `docs/ecossistema/ECRA-POR-PEDIDO.md` | spec, validator, composer, model prompt, sharing codes | 6 suites, 86 tests | VERIFIED_IMPLEMENTED (logic) | See section 7. |

## 6. Agent tool policy (verified in code)

- Risk levels: `read`, `write`, `external` (`packages/services/agente/tools.ts:7`). Declared in the source: 95 `read`, 59 `write`, 10 `external` literals, plus the API table in `packages/core/api.ts` (`call`, `phone_task`, `tap`, `long_press`, `type_text` are `external`, the last four also `internal`).
- Decision function `decide()` (`policy.ts:33`): `read` runs; `external` always asks for confirmation (proactive agents only suggest); `write` runs without confirmation unless its arguments contain words that came only from outside content (taint), then it asks; with "Agente pode agir" off, everything except `read` becomes a suggestion; apps in safe mode are denied.
- Fixed after the audit: `runTool()` applies `decide()` to every call and runs a confirm-level step only with a one-time ticket from `grantConfirmation()` bound to the tool and its arguments (5 minutes); only `runtime.ts` issues tickets (test `agente-politica-runtool`). State at `7343b4f`: `runTool()` (`tools.ts:104`) checks only `internal` and argument types. Confirmation is enforced by the callers (`runtime.ts:168`, `launcher/agentes/scheduler.ts:31`, `launcher/gerador/accoes.ts`, `launcher/gerador/dados.ts:20`). All four current callers apply the policy; a future caller could bypass it. Recommendation in [GAPS](GAPS.md#4-distributed-ai).
- `write` tools that delete exist (`notas.nota.remover`, `relogio.alarme.remover`); they rely on Undo, not on confirmation.
- The on-device phone agent (`phone_task`, `tap`, `type_text`) works through the accessibility service and is `external` plus `internal` (chat only, confirmation every step).
- Status: VERIFIED_IMPLEMENTED (`agente-runtime` 30 tests, `agente` 40 tests cover the policy table).

## 7. Generated widgets

- Format is declarative JSON (`packages/services/gerador/espec.ts`): 9 components, 4 containers, data sources `metrica`, `ferramenta` (read tools only), `hora`, `data`, and actions that name an agent tool.
- Validation `validarEspec()` (`validar.ts:189`): unknown components dropped, depth and children limits, text truncation, internal tools refused, size fitted to the grid.
- Code execution: no `eval`, `new Function`, `injectJavaScript` or WebView in `packages/services/gerador`, `launcher/gerador` or `launcher/home`. Generated widgets cannot execute code.
- Actions (`accao.ts:15`, `launcher/gerador/accoes.ts:26`): `external` opens the agent panel for confirmation; `write` runs on tap with Undo when available.
- Fixed after the audit: a spec read from a code is marked `origem: 'partilha'` (kept through re-validation, never exported); its actions that delete or send always ask for confirmation in the FDAIE panel, other writes keep Undo (`policy.ts` `IMPORT_WARN`, `accao.ts`, `accoes.ts`).
- Sharing (`partilha.ts`): code `FDAIE1.<base64url>.<4-char check>`, max 2400 characters, re-validated on the receiving phone. The check is a typo guard, not a signature. An imported code can carry a `write` action with arguments chosen by the sender (for example a note removal) that runs on one tap. Medium finding in [README](README.md#defects-found-during-the-audit).
- Status: VERIFIED_IMPLEMENTED (logic).

## 8. Conversas (apps/chat): cryptography claims

| Question | Finding | Evidence |
|---|---|---|
| Libraries | Only `tweetnacl` 1.0.3 (Unlicense). No `@noble/*`, libsodium, `expo-crypto` or `react-native-quick-crypto` imports anywhere. | grep of imports; `package.json` |
| Primitives | X25519 (`nacl.box`, `nacl.scalarMult`), XSalsa20-Poly1305 (`nacl.secretbox`), Ed25519 (`nacl.sign`), SHA-512 (`nacl.hash`) | `crypto.ts:16`, `ratchet.ts:3-7` |
| Hand-written code | No primitive is hand-written. Hand-written constructions on top of them: HMAC-SHA-512 and HKDF-SHA-512 (`kdf.ts`, tested against RFC 4231 vectors and Node crypto), X3DH-style handshake and Double Ratchet (`ratchet.ts`), Sender Keys for groups (`senderkeys.ts`), attachment encryption (`mediaCripto.ts`), safety number by iterated hash (`crypto.ts:204`), Base64 and UTF-8 codecs. The same HMAC, HKDF, Base64 and chain logic is duplicated in `packages/services/familia/cripto.ts`. No external review is recorded. | files listed |
| Random source | `crypto.getRandomValues` or Android `SecureRandom` through `PontoNearby.randomBytes`; without it encryption is disabled, never `Math.random` | `keys.ts:21-38`, `crypto.ts:128-140` |
| Shared sync key | None. There is no key shared across devices for sync; `packages/services/sync.ts` uses the account JWT and RLS, not encryption. | `sync.ts:1-8` |
| Identity and pairing | One X25519 key pair per account on this phone, private key in the Android Keystore backed vault (falls back to plain app storage when the vault is missing, with a warning). Public key published in `device_keys` by `user_id`; contacts pin it on first use and are warned on change; safety numbers for manual comparison. A second phone on the same account republishes and overwrites the key (`keys.ts:135`), so multi-device is not supported (`docs/CONVERSAS.md` section 11). Nearby (offline) pairing exchanges keys in a `ola` frame and shows the Nearby authentication digits for comparison (`perto.tsx:264`). | files listed |
| Replay protection | Double Ratchet: message keys deleted after use, duplicate throws `RatchetError('duplicate')` (`ratchet.ts:276`). Groups: skipped keys consumed once. Fallback `e2e1`: random inner id, duplicates hidden only within the loaded list (`e2e.ts:125`). | |
| Revocation | No revocation list. A key is replaced by publishing a new one. Groups and Família rotate the sender chain when a member leaves, every 1000 messages or 7 days. | `senderkeys.ts:42`, `familia/cripto.ts` header |
| Downgrade | The server decides which schemes are available (`serverCaps`, prekey bundles). It can force `e2e1` (no forward secrecy) or hide a user's key, which makes the app ask "Enviar sem cifra?" (user decision, `conversa.tsx:431-438`). | |
| Production state | Per `docs/ESTADO.md` section 4 (2027-01-01) migrations 006, 008 and 009 are not applied. The client then sets status `off-server` (`e2e.ts:42`) and sends message bodies in plaintext. The conversation screen shows no notice for `off-server` (only `no-random`, `conversa.tsx:713`); the Security screen explains it (`seguranca.tsx:43`); each message detail says "Sem cifra". Store text (`fastlane/textos/chat.json`) and `apps/chat/package.json` describe end-to-end encryption with forward secrecy. I did not query Neon, so the server state is as documented, not independently verified. | |
| Tests | `conversas-cripto` 22, `conversas-ratchet` 22, `conversas-grupos` 9, `conversas-media` 10, `conversas-perto` 8, `conversas-telefone` 8, all pass | |
| Status | Crypto logic VERIFIED_IMPLEMENTED; feature in production BLOCKED (server) with a misleading user-facing claim. Fixed after the audit: while the state is `off-server`, the chat list, each conversation and the introduction show "As mensagens ainda não estão cifradas no servidor"; store texts and `package.json` no longer claim encryption is active (test `conversas-aviso-cifra`). The E2E code path is unchanged; the server still needs 006 (Rui). | |

Phone discovery: SHA-256 of the E.164 number with a fixed prefix (`phone.ts:9`), then HMAC with a server secret before storage. The client hash of a 9-digit Angolan number is enumerable offline; the server HMAC protects only against a database dump.

## 9. Sync conflict strategy per domain

| Domain | Strategy | Evidence |
|---|---|---|
| App data sync (Carteira, Tarefas, Notas, Bem-estar, Treino, `app_settings`) | Whole-row last writer wins on the phone's `updated_at` (milliseconds, device clock); tie goes to the local dirty row; deletes are tombstones `deleted_at`; server trigger ignores an update older than the stored row (`002_sync.sql`, `sync.touch()`). A phone with a clock set in the future wins every later edit until real time passes it. No field-level merge, no HLC, no vector clock. | `schema.ts:302-307`, `db/neon/002_sync.sql` |
| Família shared items | Append-only envelopes with sender chains; expiry and purge on the server | `db/neon/012_familia.sql` (not applied) |
| Chat | Server ordered messages; edits and deletes by the author only (RLS) | `001_chat.sql`, `006` |
| Generated widgets library, personalisation | Local only, no sync | |

## 10. Remote inference

No remote inference path exists in the code. `packages/core/llm.ts` runs llama.cpp through `llama.rn` on the phone; `packages/services/ai.ts` falls back to extractive summaries; the agent's knowledge answers use the Wikipedia summary tool (`turno.ts:218`). `.env.example` still lists `EXPO_PUBLIC_ASSISTANT_URL` for a Supabase function `assistant`, but no code reads it and `supabase/` contains only one old migration. Network use by the AI layer: model downloads from `huggingface.co` and the Wikipedia tool.

## 11. Native module `modules/ponto` (Android only)

Expo modules declared in `modules/ponto/expo-module.config.json` (17). All compile inside the launcher CI build; none has an automated test that runs Kotlin; the JVM check scripts in `scripts/kotlin/` were not run in this audit. Status for each: IMPLEMENTED_UNVERIFIED, not verified on hardware.

| Expo module | JS name | Purpose |
|---|---|---|
| `PontoModule` | `Ponto` | App list, icons, package events, voice |
| `PontoExtraModule` | `PontoExtra` | Notifications, media control, torch, self-update |
| `MailModule` | `PontoMail` | IMAP and SMTP (JavaMail 1.6.7), passwords AES-GCM with a Keystore key |
| `KeyboardModule` | `PontoKeyboard` | Own IME |
| `WatchModule` | `PontoWatch` | Wear OS Data Layer |
| `NearbyModule` | `PontoNearby` | Nearby Connections P2P_CLUSTER, secure random |
| `AdBlockModule` | `PontoAdBlock` | DNS VPN |
| `PontoSystemModule` | `PontoSystem` | System panels, dynamic colours, permissions state |
| `RelogioModule` | `NothingRelogio` | Alarms, timers, world clock |
| `FicheirosModule` | `NothingFicheiros` | Media store, albums, trash |
| `PdfNativoModule` | `NothingPdf` | PdfRenderer pages and text |
| `CamaraModule` | `NothingCamara` | CameraX |
| `centro.CentroModule` | `PontoCentro` | Own notification centre |
| `PontoFundosModule` | `PontoFundos` | Generated and animated wallpapers |
| `AppTasksModule` | `NothingAppTasks` | Each app as an Android task |
| `familia.FamiliaModule` | `NothingFamilia` | Family service, usage, limits |
| `GavetaModule` | `PontoGaveta` | App categories for the drawer |

Manifest components in `modules/ponto/android/src/main/AndroidManifest.xml`: services `AlarmService`, `AdBlockVpnService`, `AdBlockTile`, `WatchListenerService` (exported, no permission, filtered by path `/nothing/cmd`), `FdaieTile`, `VoiceTile`, `MusicTile`, `PontoWallpaper`, `FundoAnimadoService`, `MediaListener`, `PontoAccessibility`, `CentroService`, `KeyboardService`, `FamiliaServico` (location and specialUse), `FamiliaGuarda` (accessibility); receivers `ClockReceiver`, `ClockBootReceiver`, `ClockWidget`, `WeekWidget`, `BatteryWidget`, `PlayerWidget`, `SearchWidget`, `UpdateReceiver`, `StoreReceiver`, `FamiliaArranque`; activities `AlarmActivity`, `AssistActivity` (exported for ASSIST), `HealthPrivacyActivity`, alias `HealthPermissionUsage`. 105 Kotlin files, 24 182 lines in the module.

## 12. Other components

| Component | Status | Evidence and limits |
|---|---|---|
| `watch/` (Wear OS, Kotlin, Compose, tiles, complication) | IMPLEMENTED_UNVERIFIED | 16 Kotlin files, 1448 lines; release `watch-v1.0.0` (2026-12-27) exists, contrary to `docs/ESTADO.md`; signed with the debug key; `applicationId` is `com.osam.nothingapp` (same as the phone, required by the Data Layer). No tests. `docs/RELOGIO.md` gives install steps, no recorded device run. Not verified on hardware. |
| `docs/RELOGIO.md` | accurate description of the code paths (`/nothing/state`, `/nothing/cmd`) | |
| `os/` overlays (`FDAIESystemUI`, `FDAIEFramework`), `os/product/fdaie.mk`, `local_manifests` | IMPLEMENTED_UNVERIFIED | Built once by `os-overlay.yml` (success 2026-12-29). Only effective in a custom ROM or with root (`os/README.md`). Signed with a throwaway key. |
| `docs/os/FDAIE-OS.md` (ROM on LineageOS, system AI service, kernel) | DOCUMENTED_ONLY | No AOSP tree, no kernel code, no device tree in the repository. Kernel strategy: PLANNED. |
| `db/neon` migrations | see table below | |
| `db/neon/functions` | `chatrt`, `diag` published (docs); `chatmedia`, `catalogo`, `academia`, `mapas`, `precos` not published | Handlers `academia`, `catalogo`, `mapas`, `precos` have tests (`*-funcao`, 23 tests); `chatrt`, `chatmedia`, `diag` (`.mjs`) have none. |
| `py/mapas` | VERIFIED_IMPLEMENTED | 23 unittest tests pass; mirrors the TypeScript price and map logic with shared vectors. |
| `supabase/` | NOT_APPLICABLE (legacy) | One old migration; `@supabase/supabase-js` still a runtime dependency, used only by `packages/core/env.ts` variables. |

### Neon migrations (state from file headers and docs, not from the database)

| File | Applied | Source of the claim |
|---|---|---|
| `001_chat.sql` | yes (PG18 project `sweet-mouse-89340748`) | `db/neon/004_pg18_migracao.md` with RLS test table of 2026-12-27 |
| `002_sync.sql` | yes | same |
| `003_realtime.md` | design note, no SQL | |
| `004_realtime.sql` | yes | same |
| `005_diagnostico.sql` | yes | `docs/ESTADO.md` section 4 |
| `006_e2e_telefone.sql` | no | header "APLICAR SÓ COM A APROVAÇÃO DO RUI"; `docs/ESTADO.md` |
| `007_diag_analise.sql` | no | header "ESTADO: escrito, NÃO aplicado" |
| `008_conversas_sigilo.sql` | no | header; `docs/ESTADO.md` |
| `009_conversas_media_estados.sql` | no | header; `docs/ESTADO.md` |
| `010` | number unused | `docs/ESTADO.md` |
| `011_catalogo.sql` | no | header "NÃO APLICADA" |
| `012_familia.sql` | no | `docs/FAMILIA.md:125` |
| `013_academia.sql` | no | header; tested on a local Postgres 16 (`docs/ACADEMIA.md:124`) |
| `014_mapas.sql` | no | header |
| `015_precos.sql` | no | header |

## 13. Security limitations summary

1. Public debug signing key on every release (critical).
2. Standalone apps declare permissions they do not use, including Health Connect (high).
3. Conversas claims end-to-end encryption that is not active on the server (high).
4. `usesCleartextTraffic: true` for every build (`app.json`, `expo-build-properties`). Fixed after the audit: network security config per app (`plugins/rede.js`).
5. Model files verified by size only; pdf.js loaded from a CDN at run time without integrity pinning. Fixed after the audit (models partly, see section 14).
6. Sync data stored in clear on the server; LWW on device clock.
7. Agent confirmation enforced by callers, not at the tool boundary; imported widget codes can run `write` actions.
8. Private keys fall back to plain storage where the vault is missing (warned in UI).
9. Mail accounts may choose security `none` (user choice).
10. `WatchListenerService` accepts commands from any node that passes Play services checks; with a public signing key, an attacker-signed watch app with the same package would be accepted.

Full list with file references and severity: [README](README.md#defects-found-during-the-audit).

## 14. Fixes after the audit

Work done on top of `ac74a3e`, not committed or released at the time of writing. Commands run after the changes: `npx tsc --noEmit` (clean), `npm test -- --ci` (139 suites, 2187 tests, all pass), `node scripts/verificar-autonomas.mjs` (clean), `node scripts/ui-auditoria.mjs` (output identical to `HEAD`), `node scripts/lojas/gerar-metadados.mjs --verificar` (up to date), `npx expo export --platform android` (bundle built), `scripts/kotlin/check-*.sh` (8 scripts pass) and `kotlinc` on `Updater.kt` against `android-all.jar` (compiles). No Gradle build, no device run.

| ID | New status | Change | Evidence | Still needs |
|---|---|---|---|---|
| H2 | VERIFIED_IMPLEMENTED (generated manifest) | `plugins/permissoes.js`: groups of permissions and components per capability, module to groups map, launcher-only list, base list. `plugins/withSolo.js` keeps only what the app's modules need and writes `tools:node="remove"` for every other managed permission (Health Connect, calendar, location, Bluetooth, nearby Wi-Fi, activity, exact alarms, battery exemption, camera, microphone, media). Conversas and Mapas now keep the camera they use; Saúde no longer asks for Bluetooth (the watch uses the Data Layer). | `__tests__/permissoes-apps.test.ts`: every permission of the `modules/ponto` manifest is classified; setup steps match the map; real `expo prebuild` for Bíblia, Conversas, Saúde, Rádio and the launcher in a temporary copy, asserting the removal entries and the launcher's full set | Gradle merge and `aapt dump permissions` on built APKs; Play Health Connect declaration for Saúde |
| H3 | VERIFIED_IMPLEMENTED (generated manifest) | `app.json`: `expo-image-picker` `microphonePermission` is a text instead of `false`, so `RECORD_AUDIO` is no longer blocked. The launcher keeps it; standalone apps keep it only through the `microfone` group (Conversas, Academia). | `permissoes-apps` (app.json check; prebuild: launcher and Conversas keep `RECORD_AUDIO`, Bíblia and Saúde remove it) | Voice notes, voice mode and dictation on a phone |
| H1 | VERIFIED_IMPLEMENTED (logic and texts) | `apps/chat/e2e.ts` `avisoSemCifra()`; `CifraNote` in the chat list, conversation and introduction; `fastlane/textos/chat.json` regenerated, `apps/chat/package.json` and `README.md` row corrected. | `__tests__/conversas-aviso-cifra.test.ts` | Migration 006 (Rui); a new Conversas release to ship the notice (version not bumped here) |
| M3, D6 | VERIFIED_IMPLEMENTED | `runTool()` calls `decide()`; deny and suggest never run; confirm runs only with a `grantConfirmation()` ticket (one use, same tool and arguments, 5 minutes); `confirmed` in the tool context is set by `runTool()`, never by the caller. The proactive scheduler and the runtime pass their taint, "Agente pode agir" and safe-mode state. | `__tests__/agente-politica-runtool.test.ts` (including a source guard: only `runtime.ts` issues tickets, nobody calls `getTool(...).run`) | None in code |
| M2 | VERIFIED_IMPLEMENTED | Specs read from a share code carry `origem: 'partilha'`; delete (`isDestructive`) and send (`external`) actions from them go to the confirmation panel with `IMPORT_WARN`; other writes keep Undo. | `agente-politica-runtool`, `gerador-partilha` | Signed share codes (GAPS section 6) |
| M9 | VERIFIED_IMPLEMENTED (logic) | `packages/core/repos.ts` (single place, list of sources); `releases.ts` `verifiedSha`, `parseSums`, `withSums`; `releasesRede.ts` reads all pages; `launcher/system.ts` `launcherUpdateFrom`; `Updater.kt` refuses without a hash and uses `SOURCES`; `Store.kt` uses the same list; `build.yml`, `apps-nothing.yml`, `watch.yml` upload `SHA256SUMS`. | `__tests__/actualizacoes.test.ts` | First release with `SHA256SUMS`; an update on a phone |
| M1 | VERIFIED_IMPLEMENTED (generated config) | `plugins/rede.js` and `withRedeSegura.js`: `network_security_config.xml` per app, `usesCleartextTraffic` removed. http allowed in any host only for modules whose hosts cannot be listed (Rádio streams, podcast episodes, Navegador, user RSS feeds) and therefore in the launcher; localhost and emulator hosts allowed for the Metro dev server. The web viewer offers https or the system browser when an http page fails. | `permissoes-apps` (prebuild checks base-config per app) | Radio and podcast playback, and Metro on a phone |
| M4 | PARTIALLY_IMPLEMENTED | `packages/core/modelosIntegridade.ts`: fixed commit and SHA-256 from the catalogue or from the Hugging Face API, native `fileSha256` (`Updater.sha256Of`, app folders only), exact size, delete on mismatch; models and vision models from earlier versions are checked once before loading. | `__tests__/modelos-integridade.test.ts` | `packages/core/modelos-resumos.json` is empty: run `node scripts/modelos-resumos.mjs` (or the `modelos.yml` workflow) where huggingface.co is reachable, review and commit |
| M5 | VERIFIED_IMPLEMENTED (page logic) | pdf.js stays on jsDelivr (worker, character maps and fonts are several MB and the worker must come from the page's secure origin), pinned by SHA-384 taken from the npm tarball whose sha512 matches the registry: `integrity` on the main script, worker fetched, hashed with `crypto.subtle` and started from a Blob. | `__tests__/pdf-pagina.test.ts` | `cmaps/` and `standard_fonts/` are still loaded without a hash; a PDF opened on a phone |
| M10 | VERIFIED_IMPLEMENTED | `THIRD_PARTY_NOTICES.md` completed (JavaMail, OpenLayers, ol-mapbox-style, pdf.js, AndroidX, Play services, models); `licencas/` with the JavaMail and pdf.js texts; the JavaMail jar keeps its licence and notice under `META-INF/licencas/jakarta-mail/`; `licencas/NPM.md` generated by `scripts/avisos-npm.mjs` for the 550 production npm packages. | `__tests__/licencas.test.ts` | Gradle build to confirm the jar contents; showing the notices inside the apps |
| C1 | PARTIALLY_IMPLEMENTED | Warning in the job summary and in release notes when the secrets are missing, CI does not fail; `docs/DISTRIBUICAO.md` has the exact steps and the four secret names. | `actualizacoes` | Rui: create the key and the four secrets |

