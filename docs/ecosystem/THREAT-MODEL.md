# FDAIE Circle: threat model (initial)

Scope: Phase 1 (identity, pairing, sessions, log, epochs, recovery). Sync, transport and the desktop are out of scope until they exist. Status words as in [ARCHITECTURE-DECISIONS](ARCHITECTURE-DECISIONS.md). Nothing below is verified on hardware.

## Assets

Device identity secrets; epoch keys; the circle log (who is in the circle); the pairing secret during its 5 minutes; the recovery file and phrase.

## Attackers

| Attacker | Capabilities assumed |
|---|---|
| Network attacker | Reads, drops, changes, replays and injects any frame on any transport (local network, Bluetooth, a relay), including during pairing. |
| Nearby observer | Sees the screen for a moment; may photograph a QR. |
| Lost or stolen device | Has one of the person's devices, possibly unlocked, possibly with root. |
| Revoked device | Was in the circle, kept all it had, is now revoked. |
| Malicious app on the same phone | Normal app permissions, no root. |
| Relay or server (Phase 2) | Carries frames; must learn nothing but sizes and timing. |

## Threats and responses

| Threat | Response | Status |
|---|---|---|
| QR substitution (the joiner is shown another device's code) | Message 2 must present a static key whose hash is in the QR; device and circle ids must match; digits compared on both real screens | Implemented, Tested |
| Man in the middle during pairing by QR | Needs the PSK and the inviter's static key; digits with commitment as second check | Implemented, Tested |
| Man in the middle during digits-only pairing | Commitment makes matching digits a 1 in 1 000 000 chance per visible attempt | Implemented, Tested |
| Replay of pairing messages or reuse of a code | One pairing per code; persisted replay cache; Noise ephemerals make replayed messages fail | Implemented, Tested |
| Expired invitation | Inviter refuses after 5 minutes; joiner refuses expired codes and codes claiming longer validity | Implemented, Tested |
| Downgrade (older version, no PSK, other pattern) | Versioned prologue binds the hello and the QR; mode and protocol must match the invitation | Implemented, Tested |
| Impersonation of a member in a session | KK with the static key from the local log; hello bound in the prologue | Implemented, Tested |
| Tampered or forged log records | Signatures, hash chain, authority rules, pinned genesis, no unknown fields, no rollback or fork accepted | Implemented, Tested |
| Revoked device reads new data | New random epoch key, not sent to it, no KK session with it | Implemented, Tested |
| Brute force of a photographed-then-expired code | 256-bit secret, one use | Implemented |
| Online guessing against an open invitation | 3 failed attempts burn the code | Implemented, Tested |
| Copy of app files from a lost phone | Secret wrapped by a non-exportable Keystore key (StrongBox or TEE when present) | Implemented, not run on a phone |
| Weak randomness | Injected `SecureRandom`; broken output refused; never `Math.random` | Implemented; native side not run on a phone |
| Recovery file stolen | Useless without the phrase (128 bits, Argon2id, AEAD over the header) | Implemented, Tested |

## Residual risks (accepted or open)

1. **Shoulder-surfed QR within 5 minutes.** Someone who photographs the code and connects first can complete the handshake. Mitigations: the real joiner's attempt then fails visibly, the inviter shows the other device's name, fingerprint and digits and requires confirmation, and the code is single use. Accepted; the screen warns not to photograph or share the code.
2. **Inviter static key visible to an active local attacker.** In XXpsk3 the PSK enters at message 3, so an attacker who knows the invitation nonce and connects during the 5 minutes learns the inviter's static public key (not any secret). Accepted; `XXpsk0` would hide it but has no published vectors ([ADR-C1](ARCHITECTURE-DECISIONS.md#adr-c1-noise-xxpsk3-for-qr-pairing-noise-xx-plus-a-committed-6-digit-code-without-qr-noise-kk-between-paired-devices)).
3. **Digits-only pairing relies on people comparing digits.** If people tap "match" without looking, a man in the middle on the local network wins. Open: the screen must make comparison the only path (no default button), to be checked with real people.
4. **Secrets in app memory.** The unwrapped identity secret and epoch keys are in JavaScript memory while used. A compromised app process or OS reads them. Accepted for Phase 1; reduced only by moving signing and DH into native code later.
5. **No post-compromise security for a compromised member that is not revoked.** It receives every new epoch key. Accepted at this size ([ADR-C3](ARCHITECTURE-DECISIONS.md#adr-c3-one-circle-key-per-epoch-sent-pairwise-over-kk-no-mls)); periodic `epoch` records do not help against it.
6. **Revocation cannot erase.** A lost device keeps what it had ([KEY-MANAGEMENT](KEY-MANAGEMENT.md#revocation-is-not-erasure)).
7. **Forks.** Two admins appending at the same time produce a fork that Phase 1 refuses; until Phase 2, only one admin should write at a time.
8. **Release signing (audit C1).** All APKs are signed with the public debug key. Anyone can ship an update of the app that reads the wrapped secrets through the app's own Keystore access. Device identity is not meaningful until Rui creates the release key. **Blocking for any real use.**
9. **No independent review.** The Noise state machine, the log rules, the pairing commitment and the recovery format were written in this project. They are tested against published vectors where vectors exist, and by attack tests otherwise, but nobody outside has reviewed them.
10. **Hardware.** Nothing has run on a phone: not the Keystore module, not StrongBox fallback, not HarmonyOS behaviour, not Hermes performance (Argon2id in particular, [RECOVERY](RECOVERY.md#parameters)).
11. **Metadata.** Transport (Phase 2) will reveal device counts, timing and sizes to a relay.
