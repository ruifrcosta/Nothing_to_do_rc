# Phase 0 audit: dashboard

Audit date **2027-01-01**. Commit **`7343b4f`** (`7343b4f77481f9cd8dd2f39a3846f0e356004d1d`, main). Evidence only: source files, tests run once at this commit, the GitHub API (read only), and the released APKs themselves. Documentation was used to locate claims, not as proof. Server state (Neon) was not queried and is taken from file headers and `docs/ESTADO.md`; where that matters, it is said.

| Document | Content |
|---|---|
| [IMPLEMENTATION-STATUS](IMPLEMENTATION-STATUS.md) | Status with evidence for every app, package, launcher subsystem, native module, backend file and claim |
| [INVENTORY](INVENTORY.md) | Apps with ids, screens, permissions, storage, services, releases, tests; every place the NOTHING name remains |
| [DEPENDENCY-MAP](DEPENDENCY-MAP.md) | Import graph, cycles, large files, duplication, external dependencies and licences |
| [REPOSITORY-PLAN](REPOSITORY-PLAN.md) | Which FDAIE repositories should exist now, later or never, with costs and a history-preserving migration |
| [GAPS](GAPS.md) | Gap per phase of the specifications, smallest first deliverables, decisions to record |

## Numbers

| Measure | Value | Evidence |
|---|---|---|
| Apps discovered | 27 | `apps/*/package.json` |
| Apps audited | 27 | this audit |
| Apps with automated tests | 27 (26 with suites importing the app; Família through 8 suites on `packages/services/familia`) | `/tmp/jest.json` mapped to imports |
| Apps with a release for the current version | 27 (26 at the start of the audit; `mapas-v2.1.0` was published at 13:46 UTC during it) | GitHub releases API, 210 releases |
| Apps ready for store distribution | **0** | criteria below |
| Other build targets | launcher (`v1.0.48`), Wear OS watch (`watch-v1.0.0`), OS overlays (artefact) | releases API |
| Automated tests | 133 suites, 2125 tests, all pass; Python 23 tests pass; `tsc --noEmit` clean | commands in [IMPLEMENTATION-STATUS](IMPLEMENTATION-STATUS.md#2-test-evidence-run-at-this-commit) |
| UI, integration or device tests | 0 | `jest.config.js` (pure logic only) |
| Features verified on hardware | 0 recorded test runs; one recorded observation (Mate 60 China blocks third-party home screens) | `docs/HUAWEI.md:81` |
| Neon SQL migrations applied | 4 of 13 files (001, 002, 004, 005), per docs | [IMPLEMENTATION-STATUS](IMPLEMENTATION-STATUS.md#neon-migrations-state-from-file-headers-and-docs-not-from-the-database) |
| Neon functions published | 2 of 7 (`chatrt`, `diag`), per docs | same |
| Release APKs inspected | 29 (27 apps, launcher, watch): all signed with the public debug key | certificate SHA-1 `5E:8F:16:06:2E:A3:CD:2C:4A:0D:54:78:76:BA:A6:F3:8C:AB:F6:25` |
| Defects found | **1 critical, 3 high**, 11 medium, 7 low | list below |
| Addressed after the audit (code, not released, not verified on hardware) | H1, H2, H3, M1, M2, M3, M5, M9, M10 fixed; C1 and M4 partly | [IMPLEMENTATION-STATUS section 14](IMPLEMENTATION-STATUS.md#14-fixes-after-the-audit); 139 suites, 2187 tests pass |

### Store readiness criteria used

Rui's own definition from the master app audit was not available word for word to this session, so the audit applied these eight criteria, derived from `docs/DISTRIBUICAO-LOJAS.md` and the rules he set. An app is ready only if all hold.

1. Signed with a private release key.
2. Merged manifest requests only permissions the app uses, with store declarations where required (Health Connect, background location, accessibility).
3. A release exists for the current version.
4. Automated tests pass.
5. Every backend the app depends on is live.
6. Core flows verified on at least one real device, with the result recorded.
7. No user-facing claim contradicted by the code or server state.
8. Name and package id cleared of the NOTHING trademark question.

All 27 apps fail 1, 2 and 6. Conversas, Família, Academia, Mapas and Música also fail 5; Conversas fails 7.

After the fixes (not yet released): criterion 2 is met in the generated manifests of the standalone apps (Health Connect declaration for Saúde still needed for Play), and Conversas no longer fails 7 once a release ships the new notice and store texts. Criteria 1 and 6 are unchanged.

## Defects found during the audit

| ID | Severity | Defect | Evidence | Status |
|---|---|---|---|---|
| C1 | Critical | Every release APK (27 apps, launcher `v1.0.48`, watch `watch-v1.0.0`) is signed with the public Android debug key. Anyone can sign an APK that Android accepts as an update of `com.osam.nothingapp` (accessibility, notification listener, package install, VPN) or any app, and the watch trusts any same-signature peer. | `plugins/withReleaseSigning.js` falls back to `signingConfigs.debug`; certificate extracted from the APK v2 signing block; `docs/ESTADO.md` problem 1 | Partly fixed after the audit: warning in job summary and release notes; key and secrets are Rui's step |
| H1 | High | Conversas is published as "cifradas ponta a ponta, com sigilo futuro", but with migration 006 not applied the client runs in state `off-server` and sends message bodies in plaintext; the conversation screen shows no notice for that state. Server state per docs, not queried. | `apps/chat/e2e.ts:42`, `apps/chat/conversa.tsx:318,713`, `apps/chat/seguranca.tsx:43`, `fastlane/textos/chat.json`, `apps/chat/package.json` | Fixed after the audit (notice in list, conversation and introduction; store texts corrected); 006 still pending |
| H2 | High | **BROKEN**: every standalone app declares 11 Health Connect permissions, calendar read and write, fine location, Bluetooth scan, advertise and connect, nearby Wi-Fi, activity recognition, exact alarms and battery optimisation exemption. Unit tests pass because they test the plugin on a synthetic manifest, not the merged one. Play rejects undeclared Health Connect use. | `plugins/withSolo.js`; androguard on all 27 APKs ([INVENTORY](INVENTORY.md#3-permissions-in-the-released-apks)) | Fixed after the audit (per-module map, real prebuild test); APK merge not yet observed |
| H3 | High | **BROKEN** (inferred from the merged manifest): `RECORD_AUDIO` is removed from every build, including the launcher and Conversas, because `expo-image-picker` is configured with `microphonePermission: false`. Voice notes (`expo-audio` recorder) and in-app speech recognition (`SpeechRecognizer`) cannot obtain the permission. Not observed on a device. | `app.json` plugin config; `node_modules/expo-image-picker/plugin/build/withImagePicker.js:44`; `apps/chat/voz.tsx:20`; `modules/ponto/.../Voice.kt:135`; APK manifests | Fixed after the audit (prebuild test); not observed on a phone |
| M1 | Medium | Cleartext HTTP allowed for the whole app in every build. | `app.json`, `expo-build-properties` `usesCleartextTraffic: true` | Fixed after the audit (network security config per app) |
| M2 | Medium | Imported widget share codes can carry `write` actions with sender-chosen arguments (for example `notas.nota.remover`) that run on one tap. The 4-character check is not a signature. | `packages/services/gerador/partilha.ts`, `accao.ts:15-21`, `launcher/gerador/accoes.ts:26` | Fixed after the audit (delete and send from imported widgets ask for confirmation) |
| M3 | Medium | Agent confirmation is enforced by each caller, not at the tool boundary; `runTool()` checks only `internal` and argument types. | `packages/services/agente/tools.ts:104`, `runtime.ts:168` | Fixed after the audit (policy and confirmation ticket in `runTool()`) |
| M4 | Medium | Models are downloaded from a mutable `resolve/main` URL and accepted if the size is at least 99 % of the expected value; no hash. Files are parsed by native llama.cpp. | `packages/core/llm.ts:47,324` | Partly fixed after the audit: SHA-256 check and fixed commit in place; catalogue hashes still to record |
| M5 | Medium | The PDF viewer loads pdf.js from `cdn.jsdelivr.net` at run time (version pinned, no integrity hash, network needed). | `apps/pdf/viewer.ts:10`, `apps/pdf/viewerScreen.tsx:31-33` | Fixed after the audit (SHA-384 pinning of script and worker); character maps and fonts not pinned |
| M6 | Medium | Sync stores app data in clear on the server (RLS only) and resolves conflicts by whole-row LWW on the device clock; a fast clock wins all later edits. Opt-in, off by default. | `packages/core/schema.ts:302`, `db/neon/002_sync.sql` | Open |
| M7 | Medium | Conversas: one key per account (a second device overwrites it), no revocation, and the server controls scheme availability, so it can force the non forward-secret `e2e1` format or trigger the "send without encryption?" prompt by hiding a key. | `apps/chat/keys.ts:135`, `sessoes.ts:3-11`, `conversa.tsx:431` | Open |
| M8 | Medium | Phone discovery sends SHA-256 of the E.164 number with a fixed prefix; 9-digit numbers are enumerable offline. | `apps/chat/phone.ts:9` | Open |
| M9 | Medium | Update path: the launcher updater skips the hash check when GitHub omits `digest`; the Store reads only the first 100 of 210 releases, so apps not released recently will stop getting update notices; both hard-code `ruifrcosta/Nothing_to_do_rc`. | `Updater.kt:57`, `packages/services/net/releases.ts:20`, `launcher/system.ts:126` | Fixed after the audit (required hash, all pages, `packages/core/repos.ts`) |
| M10 | Medium | Licence notices incomplete: JavaMail (EPL-2.0) licence and notice files are stripped from the jar; OpenLayers (BSD-2) is vendored without its licence text; `THIRD_PARTY_NOTICES.md` covers three items. | `modules/ponto/android/build.gradle:41`, `apps/mapas/vendor/openlayers.ts`, `THIRD_PARTY_NOTICES.md` | Fixed after the audit (`THIRD_PARTY_NOTICES.md`, `licencas/`) |
| M11 | Medium | The npm scope `@nothing` is not registered on npmjs.com (dependency confusion risk); the root `package.json` pins `@nothing/app-mapas` and `@nothing/app-treino` at 2.0.0 while the workspaces are 2.1.0, and the lockfile records `apps/mapas` at 2.0.0. `npm ci` still passed in CI at this commit. | `package.json`, `package-lock.json`, `npm view @nothing/core` (404) | Open |
| L1 | Low | Private keys and the local sealed store fall back to plain app storage when the Keystore vault is missing (warned in the Security screen). | `apps/chat/keys.ts:80`, `apps/chat/armazem.ts` | Open |
| L2 | Low | Mail accounts may use security `none`. | `MailModule.kt:101` | Open |
| L3 | Low | Four file-level import cycles, two in the launcher home and system code. | [DEPENDENCY-MAP](DEPENDENCY-MAP.md#3-file-level-cycles-runtime-imports) | Open |
| L4 | Low | Status documents out of date: `docs/ESTADO.md` says 127 suites and 2067 tests, no watch release, no Academia tag. | `docs/ESTADO.md` section 1 and 2 | Open |
| L5 | Low | Crypto helpers duplicated between Conversas and Família. | `apps/chat/kdf.ts`, `packages/services/familia/cripto.ts` | Open |
| L6 | Low | GNews API key ships in the client bundle as a public variable (known, documented). | `.env.example`, `docs/ESTADO.md` problem 10 | Open |
| L7 | Low | Dormant code: `@maplibre/maplibre-react-native` required but not installed (guarded); `@supabase/supabase-js` and `EXPO_PUBLIC_ASSISTANT_URL` unused. | `apps/mapas/MapaNativo.tsx:21`, `package.json`, `.env.example` | Open |

## What the audit confirms as solid

- Layering holds: no app imports the launcher or another app; no package imports up; CI enforces it (`__tests__/arquitectura.test.ts`).
- Every app builds and releases alone from the monorepo.
- Crypto uses only `tweetnacl` primitives with a secure random source check; no hand-written primitive; KDFs tested against RFC vectors; ratchet rejects duplicates and low-order points.
- Generated widgets are declarative and cannot execute code.
- No remote inference path exists; the AI runs on the phone.
- Telemetry leaves the phone only after explicit consent.

## Decisions Rui must take

1. Create the release signing key and its four secrets (C1), and decide whether the key change and the applicationId rename (`com.osam.nothing*` to FDAIE ids) ship together (recommended, one reinstall).
2. Apply migration 006 (and 008, 009) or change the Conversas store text and add an in-conversation banner (H1).
3. Approve the pending migrations and functions that block Família, Academia, Mapas and Música.
4. Create the organisation `FDAIE` and the two repositories recommended now (`.github`, `fdaie`); choose visibility per repository knowing that private CI is limited to about 2,000 minutes per month and organisation secrets do not reach private repositories on GitHub Free.
5. Accept or amend decisions D1 to D8 in [GAPS](GAPS.md#11-architecture-decisions-to-record-adrs) (Noise XXpsk3 then KK for pairing; circle key rather than MLS; HLC with per-domain merge; Tauri 2 for the desktop; one inference interface; policy at `runTool()`).
6. Choose one unlockable test device and record device runs, so that statuses can move from IMPLEMENTED_UNVERIFIED to verified.
7. Decide the copyright holder for code under the FDAIE organisation and the trademark question on NOTHING.

## How to reproduce

```sh
git checkout 7343b4f
npm test -- --ci --json --outputFile=/tmp/jest.json
(cd py/mapas && python3 -m unittest discover -s testes)
npx tsc --noEmit -p .
node scripts/codigo-morto.mjs --json
gh api 'repos/ruifrcosta/Nothing_to_do_rc/releases?per_page=100' --paginate --jq '.[].tag_name'
```

Signing certificate of a release APK: read the APK Signature Scheme v2 block (id `0x7109871a`) and print the first certificate with `openssl x509 -inform der -noout -subject -fingerprint -sha1`. Merged permissions: `androguard` `APK(path).get_permissions()`. The helper scripts used are outside the repository (`/tmp/auditscripts/`) and were not committed.
