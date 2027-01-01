# Gaps between the specifications and the code

Audit date 2027-01-01, commit `7343b4f`. "Exists" refers to code in this repository with the status given in [IMPLEMENTATION-STATUS](IMPLEMENTATION-STATUS.md). Numbers marked **target** are objectives from Rui's specifications or from `docs/ecossistema/ECOSSISTEMA.md`; none of them has been measured. This document recommends; it does not implement.

## 0. Before any phase

Two defects undermine every phase and should be fixed first:

1. **Release signing.** Every published APK is signed with the public Android debug key ([README](README.md#defects-found-during-the-audit), C1). Device identity, pairing and "trusted device" are meaningless while anyone can ship an update under the same signature. Smallest deliverable: Rui creates the release key and the four secrets; CI fails instead of falling back to the debug key (`plugins/withReleaseSigning.js`).
2. **Truthful security claims.** Conversas is described as end-to-end encrypted while the server has no migration 006 (H1). Smallest deliverable: either apply 006 (Rui's approval) or show a persistent "not encrypted" banner in the conversation screen and correct the store text.

## 1. Crypto foundation

| | |
|---|---|
| Exists | `tweetnacl` primitives only; hand-written HMAC-SHA-512, HKDF-SHA-512, X3DH-style handshake, Double Ratchet, Sender Keys, attachment encryption in `apps/chat/*`; a copy of the chain and KDF code in `packages/services/familia/cripto.ts`; Keystore-backed vault; RFC test vectors in tests. |
| Missing | One shared crypto package; a written protocol specification with versioned labels; device keys separate from account keys (today one key per account, `keys.ts:135`); key revocation; external review; cross-language test vectors (needed for a desktop in Rust). |
| Risks | Two copies drift; hand-written protocol code without review; `tweetnacl` has no ChaCha20-Poly1305 or AES-GCM, which rules out standard Noise cipher suites with the current library; plaintext fallback when the vault is missing. |
| Smallest first deliverable | `packages/crypto` that moves HMAC, HKDF, Base64 and the sender chain out of `apps/chat` and `packages/services/familia`, with both apps importing it, and the existing vectors (`conversas-cripto`, `conversas-ratchet`, `familia-cripto`) passing unchanged. No protocol change. |

## 2. Sync

| | |
|---|---|
| Exists | Opt-in sync (`packages/services/sync.ts`) of 21 tables to Neon schema `sync` with RLS; whole-row last writer wins on the device clock; tombstones; cursor by server sequence. |
| Missing | End-to-end encryption (server sees `data` jsonb); hybrid logical clock; per-field merge; device circle; blind relay; recovery copy (Argon2id in `ECOSSISTEMA.md` 4.4). |
| Risks | A device with a fast clock wins all edits (`002_sync.sql` trigger keeps the greater `updated_at`); concurrent edits to different fields of one row lose one side; moving to E2E changes what RLS can enforce (server can no longer validate content). |
| Smallest first deliverable | An HLC module (pure TypeScript, physical ms, counter, device id) and per-field LWW merge for one domain (`tasks_items`), behind the existing transport, with a property test. **Target** from `ECOSSISTEMA.md` section 11: 10 000 random operations applied in different orders converge to the same state. |

## 3. Discovery and pairing

| | |
|---|---|
| Exists | Nearby Connections (Google Play services) for Conversas "Perto de mim", with authentication digits shown; Wear OS Data Layer for the watch; QR and link invites in Família (secret hashed on the server, organiser key in the QR). |
| Missing | Local network discovery (Android `NsdManager`, mDNS on desktop); the QR circle pairing described in `ECOSSISTEMA.md` 4.3 (DOCUMENTED_ONLY); devices without Google Play services (Huawei) have no Nearby path. |
| Risks | The documented pairing is an ad hoc construction (ephemeral X25519 plus QR secret through HKDF plus 6-digit comparison); correct in outline but unreviewed, and a second custom protocol next to the chat one. |
| Smallest first deliverable | Two phones on the same Wi-Fi discover each other with `NsdManager` and complete a Noise handshake bootstrapped by a QR code (decision D1), showing matching 6-digit codes. No data sync in this step. |

## 4. Distributed AI

| | |
|---|---|
| Exists | On-device inference only (`packages/core/llm.ts`, llama.rn, 12 GGUF models); agent with tool registry, risk levels, taint tracking and confirmation (`packages/services/agente`); proactive agents limited to read and write. No remote inference path. |
| Missing | A single inference interface; a peer runtime on a stronger device; capability and privacy routing; model integrity checks (hash, pinned revision). |
| Risks | Outputs from a remote model must be treated as tainted input for tool calls; confirmation is enforced by callers, not at `runTool()` (`tools.ts:104`), so a new remote path could bypass it; GGUF files are verified by size only and parsed by native code. |
| Smallest first deliverable | (a) Move the `decide()` check into `runTool()` so every caller is covered; (b) extract an `InferenceProvider` interface around the existing llama.rn code with one implementation and no behaviour change; (c) add SHA-256 and a pinned Hugging Face revision to each entry of the model catalogue. |

## 5. Continuity

| | |
|---|---|
| Exists | Serialisable navigation state per app (`packages/core/navState.ts`, tested). |
| Missing | Publishing a continuity state, transport over the circle, expiry (10 minutes in `ECOSSISTEMA.md` 6, **target**), receiving UI. |
| Risks | Depends on pairing and the circle key; leaking document positions or routes to the server if sent before E2E exists. |
| Smallest first deliverable | "Continue on" for one app (PDF page number) between two paired phones on the same network, no server involved, behind a setting. |

## 6. Widgets and mini-apps

| | |
|---|---|
| Exists | Declarative widget spec v1, validator, rule-based composer, model prompt, share codes `FDAIE1...`, actions through the agent policy; generated widgets cannot execute code. |
| Missing | Signed share codes; treating imported specs as outside content; a public, versioned contract for third parties; a mini-app runtime and permission model (`ECOSSISTEMA.md` 9.2, DOCUMENTED_ONLY). |
| Risks | An imported code can run a `write` action with sender-chosen arguments on one tap (M2); a mini-app runtime that runs third-party code would be a new attack surface far larger than the current declarative format. |
| Smallest first deliverable | Mark specs that came from a share code as tainted, so every action from them asks for confirmation the first time; show the list of actions before import. |

## 7. Desktop station

| | |
|---|---|
| Exists | Nothing. |
| Missing | Everything: app, pairing, sync client, inference host. |
| Risks | Second implementation of the crypto protocols; toolchain cost; scope creep before the phone side is stable. |
| Smallest first deliverable | An ADR choosing the framework (decision D4) and a skeleton that completes the same pairing handshake as the phones using shared test vectors. |

## 8. Watch and companions

| | |
|---|---|
| Exists | Wear OS app `watch-v1.0.0` (tiles, complication, state from phone, commands to phone) over the Data Layer; not verified on hardware. |
| Missing | Versioned message contract; tests on both sides; watches without Google services (Huawei); own signing key (same debug key today). |
| Risks | `WatchListenerService` is exported and trusts any same-signature peer; with a public key that includes attackers. |
| Smallest first deliverable | Add a version field and a JSON schema to `/nothing/state` and `/nothing/cmd`, validated by a Jest test on the phone side and a JVM unit test on the watch side. |

## 9. FDAIE OS and kernel

| | |
|---|---|
| Exists | Two runtime resource overlays, `os/product/fdaie.mk`, privileged permission lists, a plan (`docs/os/FDAIE-OS.md`) recommending LineageOS on a Pixel 8a and a Nothing Phone (2). Overlays built once in CI (2026-12-29). |
| Missing | AOSP or LineageOS tree, build machine (GitHub runners are too small, `FDAIE-OS.md` 6.2), test device, kernel fork, OTA signing, CTS runs. Kernel strategy: PLANNED only. |
| Risks | Cost and time; GPL obligations for the kernel (separate repository, [REPOSITORY-PLAN](REPOSITORY-PLAN.md#3-evaluation-of-each-repository)); the user's own phones may not be unlockable (Mate 60 China blocks even a third-party launcher). |
| Smallest first deliverable | One LineageOS build for one unlockable test device with the launcher installed as a privileged app from `os/product`, built on a machine outside GitHub Actions, booted once, with the boot recorded as evidence. |

## 10. Independent identity (FDAIE instead of NOTHING)

| | |
|---|---|
| Exists | FDAIE brand in UI and docs (`docs/os/IDENTIDADE-FDAIE.md`); NOTHING remains in ids, scopes, schemes, assets and strings ([INVENTORY](INVENTORY.md#4-where-the-nothing-name-remains)). |
| Missing | New applicationIds, npm scope, URL schemes, asset names, store listings. |
| Smallest first deliverable | Rename the npm scope to `@fdaie` (internal only, no user impact) and register the scope on npmjs.com; schedule the applicationId change together with the new signing key. |

## 11. Architecture decisions to record (ADRs)

Each row is a recommendation with reasons. None is implemented.

Update 2027-01-01: D1 and D2 are implemented in `packages/circle` and recorded in [docs/ecosystem/ARCHITECTURE-DECISIONS.md](../ecosystem/ARCHITECTURE-DECISIONS.md) (ADR-C1, ADR-C3). D1 was corrected there: the 6 digits are derived with a commitment, because digits taken directly from the XX handshake hash can be ground by a man in the middle.

| ID | Decision | Options | Recommendation | Reasons |
|---|---|---|---|---|
| D1 | Device pairing handshake | Current TOFU key in `device_keys` plus safety number; the ad hoc QR scheme in `ECOSSISTEMA.md` 4.3; Noise XX; Noise IK; Noise XXpsk3 with the QR secret as PSK | **Noise XXpsk3** for first pairing (QR carries a one-time 32-byte PSK and the responder's static key fingerprint), then **Noise KK** between already paired devices | XX needs no prior knowledge of the peer's static key, hides the initiator's identity and gives mutual authentication; the PSK binds the session to whoever saw the QR, which replaces the 6-digit comparison as the primary check (keep the digits as a second check). IK gives 0-RTT but requires the initiator to know the responder's static key in advance and its first message is replayable, so it adds little over KK once devices are paired. Use a reviewed implementation: `@noble/curves`, `@noble/ciphers`, `@noble/hashes` in TypeScript (MIT, with published third-party audits; confirm current audit status before adopting) and `snow` in Rust for the desktop. |
| D2 | Group keys for the personal device circle | MLS (RFC 9420); pairwise sessions only; one circle key rotated on removal (the Sender Keys pattern already used in chat and Família) | **Circle key with epoch, distributed over pairwise Noise KK sessions, rotated when a device leaves** | A personal circle is small (2 to 8 devices, **target** assumption) and changes rarely; MLS brings tree management, a TypeScript ecosystem that is young, and complexity not justified at this size. Rotation on removal gives the property that matters (removed device cannot read new data). Revisit MLS if circles are shared between people (Família) and exceed tens of members. |
| D3 | Sync ordering and merge | Whole-row LWW on wall clock (today); HLC with per-field LWW; CRDT library (Automerge, Yjs) | **HLC timestamps plus per-domain merge**: per-field LWW registers for records (tasks, wallet entries, settings); add-wins sets for tags and list membership; append-only logs for events (water, workouts, check-ins); note bodies LWW first, a text CRDT only if concurrent editing of one note becomes a real need | HLC removes clock skew damage while staying close to today's model and to SQLite; per-domain rules keep the merge explainable; a full CRDT library adds weight and a storage format that is hard to migrate. Tombstones are collected only after every circle device acknowledges. |
| D4 | Desktop station framework | Tauri 2; Electron; React Native for Windows and macOS; Flutter; native per OS | **Tauri 2** | Rust core can host the crypto (`snow`, RustCrypto), sync and llama.cpp bindings in one process with a small binary; the UI can reuse the existing React Native Web build (`expo start --web` already works) inside the web view; Linux, Windows and macOS are supported. Electron duplicates a Node runtime and is heavy; React Native desktop lacks Linux; Flutter would rewrite all UI. |
| D5 | Inference interface | Keep `llm.ts` as is; one interface with providers | **One `InferenceProvider` interface** (`capabilities`, `generate` with streaming, optional `vision`, `embed`) with providers `local` (existing llama.rn code) and later `peer` (a paired station over Noise KK). A router picks by capability, battery and thermal state (`packages/core/device.ts` already reads thermal state) and a privacy flag per request. No cloud provider unless the person turns it on explicitly. Tool execution and policy stay on the device that owns the data | Keeps one code path for the agent; makes remote output explicitly tainted; avoids a second agent runtime on the desktop. |
| D6 | Policy enforcement point | Callers apply `decide()` (today); `runTool()` applies it | **`runTool()` requires a decision token** produced by `decide()` for external and tainted write calls | One place to audit; new callers (remote models, mini-apps, widgets) cannot skip confirmation. |
| D7 | Signing and ids | Keep debug key and `com.osam.nothing*`; new key only; new key and new ids together | **New key and new ids in one release**, with a data export and import step | Both changes force a reinstall; doing them together costs users one reinstall. |
| D8 | Repository boundaries | Many repositories now; monorepo plus conditions | **Monorepo in `FDAIE/fdaie` plus `.github`; split only on the conditions in [REPOSITORY-PLAN](REPOSITORY-PLAN.md)** | Matches the measured coupling and the GitHub Free limits on minutes and secrets. |
