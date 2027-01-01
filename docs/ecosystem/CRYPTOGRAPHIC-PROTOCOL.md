# FDAIE Circle: cryptographic protocol

This page lists every cryptographic operation in `packages/circle` with its exact inputs, so a second implementation (for example the desktop station in Rust with `snow` and RustCrypto, decision D4) can interoperate. Status words as in [ARCHITECTURE-DECISIONS](ARCHITECTURE-DECISIONS.md).

## Suite

| Use | Algorithm | Source | Status |
|---|---|---|---|
| Signatures | Ed25519, RFC 8032, strict verification (no ZIP-215 leniency) | `@noble/curves` 2.5.2 | Implemented, Tested (RFC 8032 vector) |
| Key agreement | X25519, RFC 7748; all-zero results refused | `@noble/curves` 2.5.2 | Implemented, Tested (RFC 7748 vector) |
| Hash | SHA-256 | `@noble/hashes` 2.5.1 | Implemented, Tested (FIPS 180-2 vector) |
| KDF | HKDF-SHA-256, RFC 5869 | `@noble/hashes` 2.5.1 | Implemented, Tested (RFC 5869 vector) |
| Noise AEAD | ChaCha20-Poly1305, RFC 8439, Noise nonce encoding | `@noble/ciphers` 2.5.0 | Implemented, Tested (Noise vectors) |
| File AEAD | XChaCha20-Poly1305 | `@noble/ciphers` 2.5.0 | Implemented, Tested (draft-irtf-cfrg-xchacha-03 vector) |
| Password KDF | Argon2id v0x13, RFC 9106 | `@noble/hashes` 2.5.1 | Implemented, Tested (RFC 9106 vector) |
| Phrase | BIP39, 128-bit entropy, English or Portuguese list | `@scure/bip39` 2.5.0 | Implemented, Tested (BIP39 reference vectors) |
| Randomness | `SecureRandom` (Android, through the native module) or `crypto.getRandomValues`; injected, never `Math.random`; output of 32+ identical bytes refused | Android, runtime | Implemented; native side not run on a phone |
| Constant-time comparison | `equalBytes` | `@noble/ciphers` | Implemented, Tested |

## Noise

Specification revision 34. State machine in `noise.ts`, validated against 11 vectors (cacophony and snow, `packages/circle/vectors/`). Protocol names used outside tests:

| Name | Use |
|---|---|
| `Noise_XXpsk3_25519_ChaChaPoly_SHA256` | pairing by QR |
| `Noise_XX_25519_ChaChaPoly_SHA256` | pairing by committed digits |
| `Noise_KK_25519_ChaChaPoly_SHA256` | sessions between members |

Implementation notes that matter for interoperability:

- Nonces are limited to 2^53 minus 1 (JavaScript safe integers) instead of 2^64 minus 2. A session is expected to end or rekey long before.
- A failed `decryptWithAd` does not advance the nonce (spec 5.1). A failed handshake message poisons the handshake; a new handshake is needed.
- Messages are at most 65 535 bytes, including the transport tag.
- Transport messages are in order: no out-of-order window in Phase 1.

## Labels

Every hash, signature and KDF input starts with a distinct label ending in a zero byte:

| Label | Where |
|---|---|
| `FDAIE-Circle/v1/device-id\0` | device id |
| `FDAIE-Circle/v1/key-binding\0` | key binding signature |
| `FDAIE-Circle/v1/static-key\0` | static key hash in the QR |
| `FDAIE-Circle/v1/fingerprint\0` | 30-digit fingerprint |
| `FDAIE-Circle/v1/log-record\0` | log record signature |
| `FDAIE-Circle/v1/record-hash\0` | log record hash |
| `FDAIE-Circle/v1/recovery-key-id\0` | recovery key id |
| `FDAIE-Circle/pair/v1\0` | pairing prologue |
| `FDAIE-Circle/v1/qr\0` | QR digest in the prologue (secret zeroed) |
| `FDAIE-Circle/v1/sas-commit\0` | pairing commitment |
| `FDAIE-Circle/v1/sas\0` | 6-digit code |
| `FDAIE-Circle/session/v1\0` | KK session prologue |
| `FDAIE-Circle/v1/epoch-subkey\0` | HKDF salt for purpose keys |

## KK sessions

Code: `session.ts`. Tests: `circle-epoch.test.ts`. Status: Implemented, Tested.

1. Initiator sends a clear hello `{v: 1, circle, from, to}` (canonical JSON) and KK message 1. Both sides use `"FDAIE-Circle/session/v1\0" || hello` as the prologue, so a changed hello fails the handshake.
2. The responder refuses the hello unless `from` is an active member of its own log (and not itself), `to` is itself and the circle matches; then it takes `from`'s current static key from the log as the KK remote static key.
3. Payloads of messages 1 and 2 carry each side's log head `{seq, head, epoch}`, so each learns whether it must sync the log first.
4. Transport frames (type 0x13) use the type byte as associated data.

A revoked device, or a device using a static key it has since rotated away, cannot complete KK with a member that has the current log.

## Epoch keys

Code: `epoch.ts`. Status: Implemented, Tested. Message (canonical JSON, only inside a KK session): `{t: "epoch-key", v: 1, circle, epoch, openedBy, key}` where `openedBy` is the hash of the record that opened the epoch. Purpose keys: `HKDF-SHA-256(ikm = epoch key, salt = "FDAIE-Circle/v1/epoch-subkey\0", info = purpose || 0 || circle id || 0 || epoch number, 32 bytes)` for `sync`, `continuity` and `relay`. Receivers check: the circle, that the epoch equals their current one (a newer epoch means "sync the log first"), `openedBy`, that the sender is the issuer (the admin device that opened the epoch, else the active Anchor, else the lowest admin id), and that they are still active.

## Recovery file

Code: `recovery.ts`. Format in [RECOVERY](RECOVERY.md). Header fields are the associated data of the XChaCha20-Poly1305 encryption, so changing any of them (including the parameter set name) makes decryption fail.

## Not in Phase 1

Sync operations signed per record, continuity messages, relay authentication, out-of-order transport, rekey scheduling, chunking of large messages, and a second implementation with shared vectors. All Planned.
