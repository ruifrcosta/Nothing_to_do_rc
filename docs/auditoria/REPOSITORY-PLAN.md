# Repository plan for the GitHub organisation FDAIE

Audit date 2027-01-01, commit `7343b4f`. Inputs: the dependency graph ([DEPENDENCY-MAP](DEPENDENCY-MAP.md)), build and release facts ([INVENTORY](INVENTORY.md)), Actions run durations read from the API, and GitHub documentation fetched on 2027-01-01. This session cannot create organisations or repositories (the GitHub API returns 403 for that), so every creation step below is Rui's.

Scope note: the repository list in Rui's specification was not available to this session word for word. The table in section 3 evaluates the repositories that his four specifications imply (system, launcher, apps, shared SDK, crypto and sync, AI, watch, desktop station, OS and kernel, backend, store, docs and brand). Rui should map his names onto these rows; the reasoning does not depend on the names.

## 1. Principles applied

1. A boundary is justified only by architecture that exists now: a different toolchain, a different licence, a different release cycle with a versioned contract, or a different audience.
2. Private by default during development; public only by decision.
3. Preserve history; never delete `ruifrcosta/Nothing_to_do_rc`.
4. Do not create what has no code. An empty repository is a plan, and plans belong in docs.
5. Installed apps must keep updating during and after any move.

## 2. Facts that constrain the plan

| Fact | Evidence | Consequence |
|---|---|---|
| Apps import only `packages/*`; the launcher imports all 27 apps and all packages; no cycles between areas | [DEPENDENCY-MAP](DEPENDENCY-MAP.md#2-area-graph) | Apps are separable in principle, but the launcher bundles them, so launcher and apps must move in lockstep. |
| Workspace packages declare no dependencies (all hoisted from the root) | `packages/*/package.json` | Splitting packages out requires declaring dependencies, building them, versioning and publishing to a registry first. |
| One native module (`modules/ponto`, 17 Expo modules, 105 Kotlin files) serves the launcher and all apps; standalone apps strip parts of its manifest | `plugins/withSolo.js` | Native code cannot be split per app without duplicating Kotlin or publishing the module as a versioned library. |
| Installed launchers and the Store read `https://api.github.com/repos/ruifrcosta/Nothing_to_do_rc/releases` and asset names `nothing.apk`, `nothing-<app>.apk`, and refuse download URLs that do not start with `https://github.com/ruifrcosta/Nothing_to_do_rc/releases/download/` | `launcher/system.ts:126-129`, `packages/services/net/releases.ts:20-41` | Moving releases to another repository breaks updates for every installed copy until a version that knows the new location is installed. A transferred repository gets API redirects, but the `startsWith` check on the new `browser_download_url` would fail. |
| The repository is public today | `gh api repos/ruifrcosta/Nothing_to_do_rc` (`visibility: public`) | Actions on standard runners are free while public. |
| GitHub Free includes 2,000 Actions minutes per month and 500 MB Actions storage for private repositories; standard runners in public repositories are free | [docs.github.com: product usage included](https://docs.github.com/en/billing/reference/product-usage-included) (stored copy 2026-10-27); [docs.github.com: Actions billing](https://docs.github.com/en/billing/concepts/product-billing/github-actions) (stored copy 2026-12-30) states the allowance as 12 USD per month and Linux 2-core at 0.006 USD per minute, which equals 2,000 minutes | Private CI is budget bound. Confirm the live figure in the organisation's billing settings before relying on it. |
| Organisation secrets are not accessible to private repositories on GitHub Free | [docs.github.com: using secrets](https://docs.github.com/actions/security-guides/using-secrets-in-github-actions) (stored copy 2026-12-16) | Each private repository that signs APKs needs its own copy of the signing secrets. More repositories means more copies of the most sensitive secret. |
| GitHub Packages on Free: 500 MB storage, 1 GB transfer per month for private packages | same product usage page | Enough for a few npm packages; every private CI install counts as transfer. |
| Measured build times | Actions API: launcher `android` job 18.3 min (2027-01-01 12:41 to 12:59); one app 11.7 min and 11.9 min (`compilar (mapas)`, two runs); CodeQL 3.3 min | Full rebuild of 27 apps plus launcher: about 27 x 11.8 + 18.3 = 337 min. |
| Artefacts per build | `apps-nothing.yml` uploads `nothing-<app>.apk` (about 42 MB) as an artefact; launcher APK about 110 MB | 12 app artefacts exceed the 500 MB private storage at the default 90-day retention. |
| Kernel code would be GPL-2.0 | `docs/os/NOTHING-REPOS.md:61`, `docs/os/FDAIE-OS.md:79` | The only boundary that is mandatory by licence. |

### CI budget if everything were private

| Scenario per month | Minutes | Fits in 2,000? |
|---|---|---|
| 50 pushes to `main` (launcher build 18.3 + CodeQL 3.3 + store texts 0.5) | about 1,100 | yes, alone |
| plus 10 app releases (11.8 each) | about 120 | yes |
| plus one full rebuild of all 27 apps (new signing key, renamed ids) | about 320 | borderline, total about 1,540 |
| 29 separate repositories, each running install, type check and tests on every push (about 3 min each) in addition to builds | grows with repository count | no, for any active month |

Today's cadence was 52 commits in 7 days (2026-12-26 to 2027-01-01), so 50 pushes per month is conservative.

## 3. Evaluation of each repository

Legend for "Exists": now, later (condition stated), never.

| Repository | Purpose | Technology | Depends on | Visibility | Release strategy | Migration source | Priority | Exists |
|---|---|---|---|---|---|---|---|---|
| `FDAIE/.github` | Organisation profile, issue templates, reusable workflows, ruleset JSON | Markdown, YAML | none | public (profile must be public to show) | none | `.github/ISSUE_TEMPLATE`, `.github/rulesets`, `.github/readme` | 1 | now |
| `FDAIE/fdaie` (monorepo) | Launcher, 27 apps, `packages/*`, `modules/ponto`, `solo/`, `plugins/`, `db/neon`, `py/mapas`, `fastlane/`, `docs/`, `watch/`, `os/` | Expo SDK 58, RN 0.88, TypeScript, Kotlin, SQL, Python | npm registry, Gradle | private during development | Keep today's tags: `v1.0.<n>` launcher, `<app>-v<semver>` apps, `watch-v<semver>` | whole `Nothing_to_do_rc` with full history | 1 | now |
| `FDAIE/fdaie-launcher` | Launcher alone | same | all 27 apps, all packages, native module | | | `launcher/`, `App.tsx`, `solo/` | | never as a separate repo: it imports every app and package (60 imports into apps); splitting it would force publishing all 27 apps as packages |
| `FDAIE/fdaie-apps` (all apps) or one repo per app | Apps outside the system repo | same | `packages/*`, native module | private | per-app tags | `apps/<app>` with `git filter-repo --path apps/<app>` | 4 | later, only if one of these holds: an app gets its own team, its own licence, or its own backend contract. Per-app repositories (27) never: 27 copies of signing secrets on Free, 27 CI setups, and the native module still shared |
| `FDAIE/fdaie-sdk` (`@fdaie/core`, `@fdaie/ui`, `@fdaie/services`, `@fdaie/native`) | Shared packages as versioned libraries for third-party mini-apps | TypeScript, GitHub Packages npm | React Native, Expo | public when the developer platform opens; private before | semver, changesets, published to GitHub Packages (`npm.pkg.github.com`) | `packages/*` | 3 | later: when the first consumer outside the monorepo exists (mini-apps platform in `docs/ecossistema/ECOSSISTEMA.md` section 9). Before that it only adds release overhead. Prerequisite: declared dependencies in each `package.json` and a build step |
| `FDAIE/fdaie-crypto` (spec and test vectors) | Protocol specification (pairing, ratchet, sender keys, sync envelope), shared test vectors for TypeScript and a future Rust desktop | Markdown, JSON vectors, later a TS package and a Rust crate | none | public (crypto should be reviewable) | tagged spec versions | new; code from `apps/chat/{crypto,kdf,ratchet,senderkeys,mediaCripto}.ts`, `packages/services/familia/cripto.ts` after unification | 2 | later: first unify into `packages/crypto` inside the monorepo (see [GAPS](GAPS.md#1-crypto-foundation)); split when a second implementation language exists |
| `FDAIE/fdaie-ai` | Model catalogue, evaluation sets, prompts, inference interface | TypeScript, JSON, optional Python | llama.rn | private | versioned catalogue | `packages/core/llm.ts`, `packages/services/agente`, `__tests__/avaliacao` | 5 | later: the agent is tightly coupled to app tools (`registerTool` in every app). Keep in the monorepo; model weights never in git (use Hugging Face) |
| `FDAIE/fdaie-watch` | Wear OS companion | Kotlin, Compose for Wear | Data Layer contract `/nothing/state`, `/nothing/cmd`; same applicationId and signing key as the phone | private | `watch-v<semver>` | `watch/` (no JS imports, own Gradle project, own workflow) | 4 | later: technically independent already, but the contract is not versioned and it must share the phone's key and id. Split after the contract has a version field and tests on both sides |
| `FDAIE/fdaie-station` (desktop) | Desktop station for distributed AI and continuity | candidate Tauri (Rust plus web UI) | crypto spec, sync protocol | private | own semver | new, no code today | 5 | later: when development starts. A different toolchain justifies its own repository from day one |
| `FDAIE/fdaie-backend` | Neon migrations and functions | SQL, Node 24 functions | Neon | private | migration numbers, function versions | `db/neon` | 6 | later: client feature detection (`serverCaps`) binds each app version to migration numbers; keeping them in one repo keeps that pairing reviewable |
| `FDAIE/fdaie-os` | AOSP manifests, product makefiles, overlays, sepolicy, prebuilt APK fetch | AOSP build system | AOSP or LineageOS tree (outside GitHub limits), launcher APKs | private | ROM builds outside GitHub runners (`docs/os/FDAIE-OS.md` section 6.2) | `os/` | 5 | later: when a target device and a build machine exist. Today `os/` has two overlays and a makefile |
| `FDAIE/android_kernel_<vendor>_<soc>` and device trees | Kernel fork and device tree for one target device | C, GPL-2.0 | vendor sources | public (GPL obligation when binaries ship) | tied to ROM releases | vendor kernel source, not this repository | 6 | later: only after the device is chosen. Mandatory separate repository by licence |
| `FDAIE/fdroid-repo` | F-Droid index hosting | F-Droid server tooling | release APKs | public | index signed with its own key | `fdroid-repo.yml` output, now a `repo` release in the current repository | 4 | later: when the F-Droid channel is switched on (needs Rui's secrets) |
| `FDAIE/fdaie-docs`, `FDAIE/fdaie-brand` | Documentation and brand assets | Markdown, fonts, icons | | | | `docs/`, `assets/`, `scripts/letra-fdaie` | | never separate: docs must change in the same pull request as code, and assets are build inputs |

Recommendation in one line: create two repositories now (`.github` and the monorepo `fdaie`), keep `Nothing_to_do_rc` as the release and update origin until the in-app update code points to the new location, and split further only when a row's condition is met.

## 4. Migration procedure that preserves history

### 4.1 Preparation (Rui)

1. Create the organisation `FDAIE` on GitHub Free. Enable two-factor requirement for members.
2. Create an empty private repository `FDAIE/fdaie` (no README, no licence, so the first push is a mirror) and `FDAIE/.github`.
3. Decide the copyright holder for the organisation (person or OSAM) before the first org release (`LICENSE` today: Rui Costa).

### 4.2 Backups

```sh
# Full mirror, all refs, all tags, kept offline
git clone --mirror https://github.com/ruifrcosta/Nothing_to_do_rc.git Nothing_to_do_rc.git
git -C Nothing_to_do_rc.git bundle create ../Nothing_to_do_rc-2027-01-01.bundle --all
git bundle verify Nothing_to_do_rc-2027-01-01.bundle
sha256sum Nothing_to_do_rc-2027-01-01.bundle > Nothing_to_do_rc-2027-01-01.bundle.sha256
# Release metadata and assets (releases are not part of git)
gh api 'repos/ruifrcosta/Nothing_to_do_rc/releases?per_page=100' --paginate > releases.json
```

Record the source commit hash in the migration log: `7343b4f77481f9cd8dd2f39a3846f0e356004d1d` at the time of this audit, or the newer head on migration day (`git rev-parse HEAD`). Issues, pull requests, Actions secrets, rulesets and Pages are not in the bundle; list them separately.

### 4.3 Option A: copy with full history (recommended)

```sh
git -C Nothing_to_do_rc.git push --mirror https://github.com/FDAIE/fdaie.git
```

The original stays where it is and keeps serving releases to installed apps. New secrets are created in `FDAIE/fdaie` (they cannot be copied). Both repositories exist; development moves to `FDAIE/fdaie`, the original is frozen except for release publishing (section 5).

### 4.4 Option B: repository transfer

Transfer `ruifrcosta/Nothing_to_do_rc` to `FDAIE` in the repository settings. History, issues, releases, stars and secrets move; GitHub redirects git and API URLs. Risk: the in-app URL prefix check fails on the redirected API response, so updates stop for installed copies. Use only after an app release that accepts both prefixes has reached users.

### 4.5 Extracting a sub-repository later (for example `watch/`)

```sh
pip install git-filter-repo           # on the migration machine
git clone https://github.com/FDAIE/fdaie.git fdaie-watch && cd fdaie-watch
git filter-repo --path watch/ --path .github/workflows/watch.yml --path docs/RELOGIO.md \
  --path-rename watch/:
git remote add origin https://github.com/FDAIE/fdaie-watch.git
git push origin --all && git push origin --tags
```

Then, in the monorepo, delete the moved paths in a normal commit that names the source hash and the new repository. `git subtree split --prefix=watch -b watch-only` is the alternative when `git filter-repo` is not available; it is slower and keeps only that prefix's history.

### 4.6 Extracting shared packages (only when section 3 says so)

1. In the monorepo: add real `dependencies` and `peerDependencies` to each `packages/*/package.json`; rename scope to `@fdaie`; add a build (`tsc` to `dist`) and `publishConfig.registry: https://npm.pkg.github.com`.
2. Publish version 1.0.0 of each package from the monorepo, consume it from one app by version, not by workspace link, and prove the app still builds.
3. Only then move `packages/` with `git filter-repo --path packages/` to `FDAIE/fdaie-sdk`, and switch the monorepo to registry versions.
4. Consumers need an `.npmrc` with `@fdaie:registry=https://npm.pkg.github.com` and a token with `read:packages`; in private CI each repository needs that token as its own secret on GitHub Free.

### 4.7 Rollback

| Failure | Rollback |
|---|---|
| Mirror push incomplete | Delete `FDAIE/fdaie`, recreate empty, push the verified bundle again (`git clone Nothing_to_do_rc-2027-01-01.bundle`, then `push --mirror`) |
| Transfer broke updates | Transfer back to `ruifrcosta` (GitHub restores redirects); publish a launcher release from the original location |
| Sub-repository extraction went wrong | The monorepo still has the paths until the removal commit; revert that commit |
| Package split broke builds | Pin the monorepo back to workspace links (revert the commit that switched to registry versions) |

## 5. Keeping installed apps updating

1. Ship one launcher and Store release that accepts both release locations (`ruifrcosta/Nothing_to_do_rc` and `FDAIE/fdaie`) and both asset name families (today's `nothing*.apk` and any new `fdaie*.apk`), and paginates the releases API (today only the first 100 of 210 releases are read).
2. Keep publishing to the original repository (a release job with a token scoped to it) until telemetry or store statistics show that old versions are gone.
3. The signing key change (the public debug key must be replaced) already forces users to uninstall and reinstall once. Do the applicationId rename (`com.osam.nothing*` to a FDAIE id) in the same release, so users go through one reinstall, not two. Provide an export and import of local data for that step.

## 6. Steps that are Rui's

| Step | Why only Rui |
|---|---|
| Create the organisation and repositories | API returns 403 from this session |
| Create the release signing key and add `NOTHING_KEYSTORE_BASE64`, `NOTHING_KEYSTORE_PASSWORD`, `NOTHING_KEY_ALIAS`, `NOTHING_KEY_PASSWORD` in each repository that signs | Secrets and key custody |
| Choose public or private per repository | Cost and exposure decision |
| Apply rulesets from `.github/rulesets` | Repository settings are refused from this session |
| Decide copyright holder and trademark (FDAIE versus NOTHING) | Legal |
