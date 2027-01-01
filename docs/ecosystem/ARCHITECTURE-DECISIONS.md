# FDAIE Circle: architecture decisions

Date 2027-01-01. Scope: Phase 1 of FDAIE Circle (cryptographic foundation), code in `packages/circle`. These records confirm or correct decisions D1 and D2 of the Phase 0 audit ([GAPS](../auditoria/GAPS.md#11-architecture-decisions-to-record-adrs)) and add the decisions Phase 1 needed.

Status words used in every Circle document:

| Status | Meaning |
|---|---|
| Implemented | Code exists in this repository. |
| Tested | A Jest test exercises it and passes (with the crypto packages installed; see ADR-C2). |
| Verified on hardware | Run on a real phone with the result recorded. **Nothing is verified on hardware yet.** |
| Planned | Designed here, not implemented. |

## ADR-C1: Noise XXpsk3 for QR pairing, Noise XX plus a committed 6-digit code without QR, Noise KK between paired devices

**Status:** Implemented, Tested. Not verified on hardware.

**Decision.**

1. **Pairing by QR:** `Noise_XXpsk3_25519_ChaChaPoly_SHA256`. The inviting device (Noise responder) shows a QR with a one-time 256-bit secret used as the PSK, its device id, the SHA-256 of its static key (labelled), a 128-bit nonce and an expiry 5 minutes ahead. The new device (initiator) checks in message 2 that the responder's static key hashes to the value in the QR before it sends its own identity in message 3.
2. **Pairing without QR (same local network):** `Noise_XX_25519_ChaChaPoly_SHA256` followed by a 6-digit code compared on both screens, derived with a **commitment** (the inviter commits to a random value inside message 2, before it sees the joiner's value in message 3, and reveals it after). Both modes use the same commitment; in QR mode the digits are a second check against a photographed code.
3. **Sessions between paired devices:** `Noise_KK_25519_ChaChaPoly_SHA256`, with both static keys taken from the circle log.
4. **Versioned prologue** in every handshake: label and version, the versions offered and chosen, the mode, the protocol name and the hash of the QR's public fields. Editing anything sent before the handshake makes it fail.

**Why this is confirmed, and what was corrected.**

- Confirmed: XXpsk3 is the placement the Noise specification lists for XX (section 9.4), and it has published test vectors in two independent implementations (cacophony, snow). XX hides the joiner's identity until the responder has proved it holds the key named by the QR; the PSK binds the session to whoever saw the QR. Mutual authentication, forward secrecy from the ephemeral keys, and identity binding come from a reviewed framework instead of a custom construction.
- Corrected: the audit's D1 kept "the 6 digits as a second check" without saying how they are derived. Digits taken directly from the handshake hash of plain XX can be ground by a man in the middle: the party that sends the last static key (or the responder, who chooses its ephemeral key after seeing the initiator's) can try about a million keys offline so that two separate handshakes show the same 6 digits. Phase 1 therefore derives the digits from the handshake hash and two 32-byte values where the inviter commits first (the Bluetooth LE numeric comparison and ZRTP pattern). A man in the middle then matches both screens with probability 1 in 1 000 000 per attempt, and every attempt is visible to the person. Test: `circle-pairing.test.ts`, "a man in the middle who relays between two digits-only handshakes shows different digits" and "the inviter cannot change its value after the joiner revealed its own".
- Corrected: the QR hash in the prologue is computed with the secret field zeroed. Otherwise message 1 (which XXpsk3 already encrypts) would carry a tag that depends on the PSK; with a 256-bit secret that is not exploitable, but the PSK is meant to enter only at the `psk` token.
- Why not psk0 (PSK from the first message, better hiding of the inviter's static key): there are no published vectors for `XXpsk0`, so it would be the only untested part. The cost of psk3 is documented in [THREAT-MODEL](THREAT-MODEL.md) (an active attacker on the local link who knows the nonce learns the inviter's static public key during the 5 minutes).

**Alternatives considered.**

| Option | Why not chosen |
|---|---|
| Current scheme (chat `device_keys` with trust on first use and safety numbers) | One key per account, server chooses which key you see, no device revocation (audit M7). Fine for chat contacts, wrong for a device circle without an account. |
| The ad hoc QR scheme of `docs/ecossistema/ECOSSISTEMA.md` 4.3 (ephemeral X25519 plus QR secret through HKDF, 6 digits) | Correct in outline, but a custom key exchange with no vectors, no identity hiding, and digits without commitment. Noise gives the same properties with a specification and vectors. |
| SPAKE2 or CPace (PAKE from a short code typed by the person) | The right tool when only a short code can be exchanged. Here a QR can carry a full 256-bit secret, which makes a PAKE unnecessary, and there is no audited, maintained PAKE in JavaScript for React Native today (the candidates are single-author packages without audits). Revisit for devices with neither camera nor screen. |
| Noise IK (0-RTT with a known responder key) | Needs the full static key in the QR, its first message is replayable, and its initiator identity is protected only by the responder's static key. Adds little over KK once paired. |
| MLS (RFC 9420) for the whole circle | See ADR-C3. |

**Residual risks.** Listed in [THREAT-MODEL](THREAT-MODEL.md): a shoulder-surfed QR within 5 minutes (mitigated by the digits and confirmation on both screens, single use, 3 failed attempts burn the code); no PAKE path for devices without a screen; no external review of the Circle code; hardware not verified.

## ADR-C2: Libraries: a thin Noise state machine over noble and scure; no other crypto dependency

**Status:** Implemented, Tested (with the packages unpacked outside the repository for verification; see "Install").

**Evaluation.**

| Candidate | Licence | Maintenance (npm, checked 2027-01-01) | React Native and Node | Verdict |
|---|---|---|---|---|
| `noise-handshake` 4.2.1 (Holepunch) | Apache-2.0 | updated 2026-11-09 | depends on `sodium-universal`, which resolves to the native `sodium-native` in Node and needs bundler aliasing to `sodium-javascript` in Metro; its API is built around Holepunch's `b4a` buffers | Not chosen: a native dependency chain in React Native for a part that is a few hundred lines of state machine. |
| `@chainsafe/libp2p-noise` 17.0.0 | Apache-2.0 OR MIT | updated 2026-12-01 | pulls `@libp2p/*`, `protons-runtime`, `uint8arraylist` and AssemblyScript crypto; only XX, and only inside libp2p streams; its handshake internals are not a public API | Not chosen: wrong pattern set and a large dependency tree. |
| Thin Noise state machine over `@noble/curves`, `@noble/hashes`, `@noble/ciphers` (Paul Miller) | MIT | curves 2.5.2 (2026-12-22), hashes 2.5.1 (2026-12-18), ciphers 2.5.0 (2026-12-08); zero dependencies beyond noble itself | pure JavaScript, ES modules; Hermes has BigInt and TextEncoder; randomness injected (Hermes has no `crypto.getRandomValues`) | **Chosen.** |
| `@scure/bip39` 2.5.0 | MIT | updated 2026-12-09; depends only on `@noble/hashes` | pure JavaScript | **Chosen** for the recovery phrase (English and Portuguese lists). |

Audits, as stated by each package's README at these versions: `@noble/curves` by Trail of Bits (2.3.0, August 2026; 0.7.3, February 2023), Cure53 (2024) and Kudelski (2023); `@noble/ciphers` by Cure53 (1.0.0, September 2024, scope everything); `@noble/hashes` by Cure53 (1.0.0, January 2022); `@scure/bip39` self-audited at 2.2.0 and Cure53 at 1.0.0. Code added since those audits has not been audited by a third party.

**The Noise state machine is written here** (`packages/circle/noise.ts`, about 300 lines) and follows the specification (revision 34) section by section: 5.1 CipherState, 5.2 SymmetricState, 5.3 HandshakeState, 7 patterns, 9 PSK handling (the `e` token also calls MixKey in PSK handshakes), 11.3 Rekey. It contains no primitive: DH, AEAD, hash and HKDF come from noble through `packages/circle/primitives.ts`, the only file that touches a primitive. It is validated against **11 published vectors**: 8 from cacophony (NN, XX, KK, NNpsk0, NNpsk2, XXpsk3, KKpsk0, KKpsk2) and 3 from snow (NN, XX, KK), bundled unmodified with their licences in `packages/circle/vectors/` (see its README). Every handshake message, transport message and handshake hash matches.

The primitive wiring is checked against RFC 8032 (Ed25519), RFC 7748 (X25519), RFC 5869 (HKDF), RFC 9106 (Argon2id), FIPS 180-2 (SHA-256), draft-irtf-cfrg-xchacha-03 (XChaCha20-Poly1305) and the BIP39 reference vectors (`circle-primitives.test.ts`).

**Install.** Not installed in this change (the session was not allowed to run `npm install`). Rui's step:

```sh
npx expo install @noble/curves@2.5.2 @noble/hashes@2.5.1 @noble/ciphers@2.5.0 @scure/bip39@2.5.0
node scripts/avisos-npm.mjs   # refresh licencas/NPM.md
```

Notes: `@scure/bip39` 2.5.0 pins `@noble/hashes` 2.5.0 while `@noble/curves` 2.5.2 pins 2.5.1, so npm keeps two copies of `@noble/hashes` (about 60 KB); harmless, and it disappears when the next bip39 release moves to 2.5.1. The packages are ES modules only; `jest.config.js` already adds `@noble` and `@scure` to the packages Babel transforms. Until they are installed, `primitives.ts` loads them with `require` inside `try` (Metro treats that as an optional dependency, as `apps/mapas/MapaNativo.tsx` already does), `circleCryptoAvailable()` is false, the Circle screen stays hidden, and the six Circle test suites are skipped with the install command in their names.

## ADR-C3: One circle key per epoch, sent pairwise over KK; no MLS

**Status:** Implemented, Tested.

**Decision.** Each epoch has a fresh random 256-bit key (never derived from the previous one). A new epoch starts on every revocation, key rotation or explicit request. The issuer (the admin device that opened the epoch, else the Anchor) sends the key to every active member, one KK session each. A receiver accepts it only from the issuer named by its own copy of the log, only for its current epoch, and only if the key names the record that opened that epoch. Purpose keys (`sync`, `continuity`, `relay`) come from the epoch key through HKDF-SHA-256.

**Trade-off against MLS.** MLS gives logarithmic cost per change and post-compromise security through tree updates. For a personal circle of under 20 devices that changes a few times a year, pairwise distribution costs at most 19 small messages per change, is easy to audit, and reuses the same KK sessions that sync will use. The JavaScript MLS implementations are young and unaudited. What pairwise distribution does not give: post-compromise security for a device that is compromised and not revoked (it will receive every new key). Revisit if circles become shared between people (Família) or grow past about 50 devices.

## ADR-C4: Device secrets wrapped by an Android Keystore key, not stored in the Keystore

**Status:** Implemented (Kotlin compiles against the Android classes); native side not run on a phone.

Android Keystore supports Ed25519 and X25519 only on Android 13 or later and only where the KeyMint implementation includes Curve 25519. HarmonyOS phones (no Google services, a target of this project) and older Android do not. Keeping the keys inside the Keystore would also move every Noise DH into native code, splitting the protocol across two languages. So the 64-byte device secret is generated in Kotlin by `SecureRandom`, encrypted with an AES-256-GCM key that lives in AndroidKeyStore (StrongBox first, then TEE, then software, and the level is shown to the person), and stored wrapped in private preferences. The clear secret reaches JavaScript memory when it is used. Details and what this does not protect: [KEY-MANAGEMENT](KEY-MANAGEMENT.md).

## ADR-C5: Append-only signed circle log; Phase 1 keeps it linear

**Status:** Implemented, Tested.

Records (genesis, add, update, rotate-keys, revoke, epoch, recovery-key, recovery-key-revoke) are canonical JSON, signed with Ed25519 under a domain label, each naming the SHA-256 of the previous record. Every member verifies the whole chain from the genesis hash it pinned when it joined. A second record at the same position is a fork and is refused; merging forks is Phase 2. Rules: [DEVICE-IDENTITY](DEVICE-IDENTITY.md#circle-log).

## ADR-C6: Recovery kit = encrypted file plus 12-word phrase; no device key in it

**Status:** Implemented, Tested (round trip with cheap parameters in every run; the real parameter set in a slow test, `CIRCLE_SLOW=1`).

Argon2id (set `argon2id-v1`: 64 MiB, 3 passes, 1 lane) turns 128 bits of BIP39 entropy into the key of an XChaCha20-Poly1305 file that holds the log, the epoch keys and a recovery signing key registered in the log. Device identity keys are never exported. Restoring adds a new device, revokes the lost ones, retires the used recovery key and opens a new epoch. [RECOVERY](RECOVERY.md).
