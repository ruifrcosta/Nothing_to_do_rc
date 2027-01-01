# Inventory (Phase 0 audit)

Audit date 2027-01-01, commit `7343b4f`. Facts below come from `apps/*/package.json`, the source files, the import graph described in [DEPENDENCY-MAP](DEPENDENCY-MAP.md), the GitHub releases API (read only) and the merged manifests of the released APKs. Status of each item is in [IMPLEMENTATION-STATUS](IMPLEMENTATION-STATUS.md).

## 1. Build targets

| Target | Android id | Version source | Latest release | Build workflow |
|---|---|---|---|---|
| Launcher (FDAIE OS shell) | `com.osam.nothingapp` | `1.0.<run_number>` set in CI (`build.yml:58`); `app.json` says 0.1.0 | `v1.0.48` (2027-01-01); `v1.0.49` building at audit time | `build.yml`, every push to `main` except docs paths, about 18 min per run |
| 27 standalone apps | `com.osam.nothing.<app>` | `apps/<app>/package.json` | one tag per app, see table 2 | `apps-nothing.yml`, only apps whose version has no tag, about 12 min per app, 4 in parallel |
| Wear OS watch | `com.osam.nothingapp` (namespace `com.osam.nothing.watch`) | `watch/versao.properties` 1.0.0 | `watch-v1.0.0` (2026-12-27) | `watch.yml` |
| OS overlays | n/a | n/a | artefact only | `os-overlay.yml` |

Releases counted: 210 (41 launcher, 168 app tags, 1 watch). Every APK inspected is signed with the public Android debug certificate (see [IMPLEMENTATION-STATUS](IMPLEMENTATION-STATUS.md#3-launcher-and-release-pipeline)).

## 2. Apps

Screens: keys of the `screens` object passed to `registerModule` (extracted from the source). Storage: SQLite means `@nothing/core/db` (`nothing.db`); KV means `@nothing/core/storage` (AsyncStorage); Vault means `@nothing/core/security` (Android Keystore AES-GCM). Tests: suites importing the app's code and their test count (all pass).

| App | Package id | Module id(s) | Version | Purpose | Screens | Storage | Backend | Main external services | Current release | Tests |
|---|---|---|---|---|---|---|---|---|---|---|
| academia | `com.osam.nothing.academia` | academy | 1.0.0 | Short games on technology, architecture and agents, spaced review, rankings | 9: index, jogar, arq, agentes, feynman, nback, progresso, ranking, conta | KV | Neon function `academia` + migration 013 (not live) | none beyond Neon | `academia-v1.0.0` | 2, 48 |
| agenda | `com.osam.nothing.agenda` | calendar | 1.1.0 | Phone calendar and local events | 1: index | KV, device calendar | none | none | `agenda-v1.1.0` | 2, 50 |
| anime | `com.osam.nothing.anime` | anime | 1.2.0 | Anime and manga from official and licensed sources | 5: index, ficha, temporadas, horario, pesquisa | KV | none | Jikan, AniList, MangaDex, Kitsu | `anime-v1.2.0` | 1, 5 |
| biblia | `com.osam.nothing.biblia` | bible | 1.1.0 | Bible in public domain translations | 3: index, book, chapter | KV | none | bible-api.com | `biblia-v1.1.0` | 2, 19 |
| carteira | `com.osam.nothing.carteira` | wallet | 1.1.0 | Cards, receipts and expenses on the phone | 11: index, movimento, movimentos, conta, orcamentos, fixas, relatorios, cambio, cripto, cartoes, cartao | SQLite, KV | optional sync (002) | Frankfurter, open.er-api, CoinGecko | `carteira-v1.1.0` | 3, 55 |
| catalogo | `com.osam.nothing.catalogo` | catalog | 1.1.0 | Catalogue of public APIs used by the system | 3: index, category, api | KV, bundled `snapshot.json` | none | GitHub raw | `catalogo-v1.1.0` | 1, 27 |
| chat (Conversas) | `com.osam.nothing.chat` | chat | 1.3.0 | Messaging with E2E design, attachments, statuses, stickers, offline nearby | 21: index, conversation, room, new, group, account, delete, security, safety, phone, report, nearby, search, status, statusView, statusNew, stickers, settings, gallery, contact, intro | KV, Vault, files, local sealed store | Neon Auth, Data API, Realtime, `chatrt`; 006, 008, 009, `chatmedia` not live | Neon only | `chat-v1.3.0` | 17, 160 |
| correio | `com.osam.nothing.correio` | mail | 1.1.0 | Mail with the person's own IMAP and SMTP accounts | 9: index, message, compose, setup, folders, list, drafts, accounts, avisos | KV; passwords in native prefs `nothing_mail` encrypted with Keystore key | none | user's mail servers | `correio-v1.1.0` | 2, 43 |
| estudo | `com.osam.nothing.estudo` | study | 1.1.0 | Open papers, spaced repetition cards, on-device model | 8: index, pesquisa, artigo, biblioteca, cartoes, cartao, rever, temas | SQLite, KV, files | none | OpenAlex, arXiv, Europe PMC, Wikipedia | `estudo-v1.1.0` | 2, 52 |
| familia | `com.osam.nothing.familia` | family | 1.1.0 | Family sharing with consent: location, places, screen time, limits | 11: index, join, convidar, membro, partilha, regras, lugares, lugar, pedidos, mapa, definicoes | via `packages/services/familia` (Vault, KV) | migration 012 (not live) | OpenStreetMap tiles | `familia-v1.1.0` | 0 direct; 8, 59 in the service |
| ficheiros | `com.osam.nothing.ficheiros` | files, gallery | 1.1.0 | Files and gallery | 7: index, foto, video, pdf, pasta, lixo, espaco | native media store | none | none | `ficheiros-v1.1.0` | 2, 41 |
| leitura | `com.osam.nothing.leitura` | reading | 1.1.0 | Public domain books and texts | 8: index, estantes, book, article, offline, texto, gbook, googlechave | KV, Vault (Google Books key) | none | Gutendex, Open Library, Internet Archive, Standard Ebooks, Wikisource, Google Books | `leitura-v1.1.0` | 2, 24 |
| mapas | `com.osam.nothing.mapas` | maps | 2.1.0 | Open maps, routes, voice guidance, offline maps, crowd traffic, shopping search with community prices | 3: index, place, offline | KV, files (offline tiles) | `mapas`, `precos` + 014, 015 (not live) | Overpass, Nominatim, Photon, OSRM demo, Valhalla (optional), OpenFreeMap, Open-Meteo | `mapas-v2.1.0` (published 13:46 UTC during the audit) | 3, 13 (+64 service, 23 Python) |
| motivacao | `com.osam.nothing.motivacao` | motivation | 1.2.0 | Quotes and daily goals | 1: index | KV | none | none | `motivacao-v1.2.0` | 2, 15 |
| musica | `com.osam.nothing.musica` | audio | 1.2.0 | Open music sources, local library, player | 26 (index, player, album, playlist, artist, podcast, ...) | KV, Vault, files (downloads) | `catalogo` + 011 (not live) | Audius, Jamendo, Deezer preview API, MusicBrainz, ListenBrainz, LRCLIB, Internet Archive, LibriVox, iTunes search | `musica-v1.2.0` | 1, 18 (+56 service) |
| navegador | `com.osam.nothing.navegador` | browser | 1.2.0 | In-app browser and video player | 3: index, pagina, video | KV | none | DuckDuckGo, Startpage | `navegador-v1.2.0` | 1, 2 |
| notas | `com.osam.nothing.notas` | notes | 1.1.0 | Notes with folders, tags, attachments | 5: index, ver, editar, pastas, lixo | KV, files; SQLite tables synced | optional sync | none | `notas-v1.1.0` | 2, 51 |
| noticias | `com.osam.nothing.noticias` | news | 1.2.0 | News from open feeds by topic | 4: index, article, guardados, fontes | KV | none | 20+ RSS feeds (RTP, Público, BBC, Angolan outlets), GNews (key in bundle) | `noticias-v1.2.0` | 2, 37 |
| pdf | `com.osam.nothing.pdf` | pdf | 1.2.0 | PDF reader and tools | 3: index, ver, novo | KV, files | none | pdf.js from `cdn.jsdelivr.net` | `pdf-v1.2.0` | 3, 44 |
| radio | `com.osam.nothing.radio` | music | 1.1.0 | Open radio stations | 2: index, lista | KV | none | Radio Browser | `radio-v1.1.0` | 2, 23 |
| relogio | `com.osam.nothing.relogio` | clock | 1.1.0 | Alarms, timer, stopwatch, world clock | 2: index, alarme | KV, native alarms | none | none | `relogio-v1.1.0` | 2, 55 |
| saude | `com.osam.nothing.saude` | health-today, health, fasting, wellbeing, calories | 1.5.0 | Health, fasting, wellbeing, calories, watch link | 23 (index, planos, fases, historico, agua, sono, passos, refeicao, ...) | SQLite, KV, Vault, files; Health Connect | optional sync | Open Food Facts, USDA FDC, Hugging Face (vision model) | `saude-v1.5.0` | 8, 219 |
| som | `com.osam.nothing.som` | sound | 1.1.0 | Volumes, modes, equaliser | 1: index | KV | none | none | `som-v1.1.0` | 1, 7 |
| store | `com.osam.nothing.store` | store | 1.1.0 | Store for free apps and the system's own apps | 7: index, lista, pesquisa, app, actualizacoes, nothing, definicoes | KV, files | GitHub releases API | F-Droid, IzzyOnDroid | `store-v1.1.0` | 2, 22 |
| streaming | `com.osam.nothing.streaming` | streaming | 1.1.0 | Films, series and TV from open and official sources | 8: index, film, yt, canal, show, tmdb, procurar, definicoes | KV, Vault (TMDB key) | none | TMDB, TVmaze, Internet Archive, NASA images, links to official services | `streaming-v1.1.0` | 2, 31 |
| tarefas | `com.osam.nothing.tarefas` | tasks | 1.1.0 | Tasks with due dates, lists, reminders | 4: index, editar, listas, lista | SQLite, KV | optional sync | none | `tarefas-v1.1.0` | 4, 81 |
| treino | `com.osam.nothing.treino` | workout | 2.1.0 | Plans by goal, guided session, records, progression | 5: index, corpo, biblioteca, progresso, session | SQLite, KV, files | optional sync | GitHub raw (exercise data) | `treino-v2.1.0` | 4, 63 |

Independent build status: all 27 apps build alone with `NOTHING_APP=<app>` (`app.config.js`, `metro.config.js` swapping `launcher/shell` for `solo/shell.tsx`), and all 27 have a release for their current version. `scripts/verificar-autonomas.mjs` checks the import rules. No app is ready for store distribution (criteria in [README](README.md#store-readiness-criteria-used)).

## 3. Permissions in the released APKs

Read with androguard from the 27 app APKs (the release of each current version; Mapas from `mapas-v2.0.0`) and the launcher `v1.0.48`.

Base set present in **every** standalone app (39): `ACCESS_COARSE_LOCATION`, `ACCESS_FINE_LOCATION`, `ACCESS_NETWORK_STATE`, `ACCESS_WIFI_STATE`, `ACTIVITY_RECOGNITION`, `BLUETOOTH`, `BLUETOOTH_ADMIN`, `BLUETOOTH_ADVERTISE`, `BLUETOOTH_CONNECT`, `BLUETOOTH_SCAN`, `CHANGE_WIFI_STATE`, `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_MEDIA_PLAYBACK`, `INTERNET`, `MODIFY_AUDIO_SETTINGS`, `NEARBY_WIFI_DEVICES`, `POST_NOTIFICATIONS`, `READ_APP_BADGE`, `READ_CALENDAR`, `WRITE_CALENDAR`, `READ_EXTERNAL_STORAGE`, `WRITE_EXTERNAL_STORAGE`, `RECEIVE_BOOT_COMPLETED`, `REQUEST_IGNORE_BATTERY_OPTIMIZATIONS`, `SCHEDULE_EXACT_ALARM`, `USE_BIOMETRIC`, `VIBRATE`, `WAKE_LOCK`, and 11 Health Connect permissions (`health.READ_EXERCISE`, `READ_HEART_RATE`, `READ_HYDRATION`, `READ_RESTING_HEART_RATE`, `READ_SLEEP`, `READ_STEPS`, `READ_TOTAL_CALORIES_BURNED`, `READ_WEIGHT`, `WRITE_EXERCISE`, `WRITE_HYDRATION`, `WRITE_WEIGHT`). Plus launcher badge permissions added by libraries.

| App | Extra beyond the base set |
|---|---|
| familia | `ACCESS_BACKGROUND_LOCATION`, `FOREGROUND_SERVICE_LOCATION`, `FOREGROUND_SERVICE_SPECIAL_USE`, `PACKAGE_USAGE_STATS`, `SYSTEM_ALERT_WINDOW` |
| ficheiros | `READ_MEDIA_AUDIO`, `READ_MEDIA_IMAGES`, `READ_MEDIA_VIDEO`, `READ_MEDIA_VISUAL_USER_SELECTED` |
| navegador | `FOREGROUND_SERVICE_SPECIAL_USE` |
| notas, saude | `CAMERA` |
| relogio | `FOREGROUND_SERVICE_SYSTEM_EXEMPTED`, `USE_FULL_SCREEN_INTENT` |
| all others | none |

What the base set should be, by app: only Saúde uses Health Connect; only Agenda uses the calendar; only Mapas, Família and the weather card use location; only Conversas (nearby) uses Bluetooth and nearby Wi-Fi. The cause is in `plugins/withSolo.js` (see [IMPLEMENTATION-STATUS](IMPLEMENTATION-STATUS.md#3-launcher-and-release-pipeline)).

`RECORD_AUDIO` is absent from every APK, including the launcher and Conversas: `app.json` sets `expo-image-picker` `microphonePermission: false`, which makes the plugin emit `tools:node="remove"` for `RECORD_AUDIO` (`node_modules/expo-image-picker/plugin/build/withImagePicker.js:44`). Conversas voice notes (`apps/chat/voz.tsx`, `expo-audio` recorder) and in-app speech recognition (`Voice.kt:135`, `SpeechRecognizer`) need that permission. Inferred from the manifest; not observed on a device.

Launcher `v1.0.48` additionally holds `ACCESS_BACKGROUND_LOCATION`, `CAMERA`, `PACKAGE_USAGE_STATS`, `REQUEST_INSTALL_PACKAGES`, `SYSTEM_ALERT_WINDOW`, `UPDATE_PACKAGES_WITHOUT_USER_ACTION`, and binds accessibility, notification listener, IME, VPN and wallpaper services.

## 4. Where the NOTHING name remains

Counts are `grep -rIE` lines (and files) outside `node_modules` and `.git` at this commit.

| Kind | Examples | Count | Rename impact |
|---|---|---|---|
| Android applicationId, launcher and watch | `com.osam.nothingapp` (`app.json`, `watch/app/build.gradle.kts:29`) | 43 lines, 28 files | A new applicationId is a new app: existing installs cannot update, and local data (SQLite `nothing.db`, AsyncStorage, Keystore vault keys, Conversas identity keys, Health Connect grants, home role, accessibility and notification access) is not carried over. Phone and watch must change together (the Wear Data Layer needs the same id and signature). |
| Android applicationId, apps | `com.osam.nothing.<app>` (27 in `apps/*/package.json`, `releases.ts:43`, fastlane metadata) | 211 lines, 94 files | Same as above for each app. Because the signing key must change anyway (public debug key), installs must be replaced once regardless; changing ids at the same moment turns two breaking migrations into one. |
| npm scope | `@nothing/core`, `@nothing/app-*` | 2644 lines, 618 files | Internal only, no user impact; mechanical codemod plus `package-lock.json` regeneration. The `@nothing` scope is not registered on npmjs.com (404 for `@nothing/core`, `@nothing/ui`, `@nothing/app-mapas`), which is a dependency confusion risk if any spec ever misses the workspace. `@fdaie` was also free at audit time. |
| Native module JS names | `NothingRelogio`, `NothingFicheiros`, `NothingPdf`, `NothingCamara`, `NothingAppTasks`, `NothingFamilia` | 6 modules | JS and Kotlin must change in the same release; no user impact. |
| Kotlin packages | `expo.modules.ponto.*` (no NOTHING); watch `com.osam.nothing.watch.*` (16 declarations) | 16 | Internal, low risk, independent of applicationId. |
| Env vars and CI secrets | `NOTHING_APP` (31), `NOTHING_DONE` (14), `NOTHING_KEYSTORE*`, `NOTHING_KEY_ALIAS`, `NOTHING_KEY_PASSWORD`, `NOTHING_RELEASES`, `NOTHING_CANAL`, `NOTHING_SABOR` | 127 lines, 43 files | CI only. Renamed secrets must be created again by Rui (values cannot be read back). |
| Public client config | `EXPO_PUBLIC_*` (Neon URLs, GNews, Jamendo, Supabase legacy, `ASSISTANT_URL` unused) | 18 names in code and `.env.example` (2 more appear only as a lesson example in `apps/academia/conteudo/diagnostico.json`) | No NOTHING in the names; listed because they ship in every bundle. |
| Workflow names and release assets | "Compilar apps NOTHING", `nothing.apk`, `nothing-<app>.apk`, `nothing-watch.apk` | 46 lines, 17 files | Installed launchers and the Store look for these exact asset names and for `https://api.github.com/repos/ruifrcosta/Nothing_to_do_rc/...` (`launcher/system.ts:126-129`, `releases.ts:20,38,41`). Renaming assets or moving releases breaks in-field updates unless old and new names are published side by side for a transition period. |
| URL schemes and deep links | `nothingapp://` (launcher, family invites, API links), `nothing<app>://` (`app.config.js`) | 99 lines | Printed QR invites and shortcuts stop working; keep the old scheme registered as an alias. |
| Wear Data Layer paths | `/nothing/state`, `/nothing/cmd` | 2 paths | Phone and watch must change together; keep both during transition. |
| Storage names | SQLite `nothing.db`, prefs `nothing_mail`, Keystore alias `nothing_mail_vault` | 3 | Invisible to users. Renaming loses data unless migrated. Recommendation: never rename. |
| Protocol constants | `nothing:conversas:telefone:v1:` (phone hash prefix), HKDF labels `NOTHING-Conversas-X3DH`, `-RK`, `-MSG`, `NOTHING-SPK` | 5 | Changing them breaks existing sessions, hashes and interoperability between versions. Recommendation: keep; replace only with a new protocol version. |
| User-facing strings in code | "O NOTHING ...", permission rationales in `app.json`, app name `NOTHING` in `app.json` | about 289 TS/TSX lines outside comments, 52 Kotlin/XML lines, `app.json` 4 | Visible brand; low technical risk; needs copy review. |
| Store texts | `fastlane/` (metadata, F-Droid, Obtainium, `textos/*.json`) | 317 lines, plus 86 package id lines | Must match the applicationId change. |
| Docs | `docs/**`, `README.md` | 342 + 7 lines | Editorial. |
| Tests | `__tests__` | 61 NOTHING lines, 377 `@nothing/` lines, 26 package id lines | Follow the code. |
| Word "Nothing" (title case) | mostly trademark notes | 55 lines, 15 files | `docs/os/NOTHING-REPOS.md` already flags the Nothing Technology Limited trademark. |

## 5. Other inventories

| Item | Count | Source |
|---|---|---|
| TypeScript files scanned (apps, packages, launcher, modules, solo, root) | 684 | [DEPENDENCY-MAP](DEPENDENCY-MAP.md) |
| Kotlin files in `modules/ponto` | 105 (24 182 lines) | `find` |
| Expo modules | 17 | `modules/ponto/expo-module.config.json` |
| Neon SQL migrations | 13 files (001 to 015, no 003 SQL, no 010) | `db/neon` |
| Neon functions | 7 (`academia`, `catalogo`, `chatmedia`, `chatrt`, `diag`, `mapas`, `precos`) | `db/neon/functions` |
| GitHub workflows | 10 | `.github/workflows` |
| Jest suites and tests | 133, 2125 | `/tmp/jest.json` at this commit |
| Python tests | 23 | `py/mapas/testes` |
