# FDAIE Circle: device pairing

Code: `packages/circle/pairing.ts`. Tests: `__tests__/circle-pairing.test.ts`. Decision record: [ADR-C1](ARCHITECTURE-DECISIONS.md#adr-c1-noise-xxpsk3-for-qr-pairing-noise-xx-plus-a-committed-6-digit-code-without-qr-noise-kk-between-paired-devices).

| Item | Status |
|---|---|
| QR payload format v1, parser with expiry and validity checks | Implemented, Tested |
| Pairing by QR over Noise XXpsk3 | Implemented, Tested |
| Pairing without QR over Noise XX with committed 6-digit code | Implemented, Tested |
| Replay cache (persisted), one pairing per code, 3 failed attempts burn it | Implemented, Tested |
| Downgrade protection (versioned prologue, mode and protocol bound) | Implemented, Tested |
| Membership record signed by the inviter, log and epoch key to the joiner | Implemented, Tested |
| QR shown in "Os meus dispositivos" (behind `EXPO_PUBLIC_FDAIE_CIRCLE=1`) | Implemented, not tested on screen |
| Camera scanner | Planned (the screen has a paste field stub) |
| Transport (local network, Bluetooth, blind relay) | Planned (Phase 2); the protocol only takes and returns frames as bytes |
| Any of the above between two phones | Not verified on hardware |

## Roles

- **Inviter:** a device already in the circle with the `admin` capability. Noise responder.
- **Joiner:** the new device. Noise initiator. It asks for a role other than Anchor.

## QR payload v1

Text `fdaie-circle:1:` followed by base64url (no padding) of exactly 122 bytes:

| Offset | Bytes | Field |
|---|---|---|
| 0 | 1 | version, 1 |
| 1 | 1 | flags, 1 (PSK present); any other value is refused |
| 2 | 16 | circle id |
| 18 | 16 | inviter device id |
| 34 | 32 | `SHA-256("FDAIE-Circle/v1/static-key\0" || inviter static key)` |
| 66 | 32 | one-time pairing secret (the PSK) |
| 98 | 16 | nonce (invitation id, replay cache key) |
| 114 | 8 | expiry, ms since 1970, big-endian; 5 minutes after creation |

The joiner refuses an expired code, and a code that claims to be valid for more than 5 minutes plus 1 minute of clock skew. The inviter's clock is the one that decides. A prefix `fdaie-circle:` with another version is reported as a version problem, not as damage. The screen keeps the window out of screenshots and recents (`FLAG_SECURE`) while the code is visible.

## Messages

Every frame starts with a one-byte type. All of them are plain bytes, so any transport can carry them.

| Type | Direction | Content |
|---|---|---|
| 0x01 hello | joiner to inviter, clear | canonical JSON `{v, offered, mode, invite, protocol}` |
| 0x02 message 1 | joiner to inviter | Noise `e` (XXpsk3 also encrypts the empty payload) |
| 0x03 message 2 | inviter to joiner | Noise `e, ee, s, es`; payload: inviter device id, circle id, name, signing key, key binding, commitment `SHA-256("FDAIE-Circle/v1/sas-commit\0" || N_R)` |
| 0x04 message 3 | joiner to inviter | Noise `s, se` (and `psk` in QR mode); payload: joiner device id, name, role, signing key, key binding, `N_I` |
| 0x05 reveal | inviter to joiner, Noise transport | `N_R` |
| 0x06 confirm | joiner to inviter, transport | `{ok: true}` when the person says the digits match |
| 0x07 welcome | inviter to joiner, transport | the full log including the new `add` record, and the current epoch key |

Transport frames use the frame type as associated data. A welcome larger than one Noise message (65 535 bytes) is refused in Phase 1; chunking is Phase 2 (a circle under 20 devices stays far below).

## Checks, in order

1. **Hello (inviter):** an open invitation, not expired; version 1 offered; mode and protocol equal the invitation's (a QR invitation only speaks XXpsk3; digits-only only XX); the invitation id matches and is not in the replay cache. A half-open handshake blocks a new hello for at most 30 seconds.
2. **Prologue (both):** `"FDAIE-Circle/pair/v1\0" || canonical JSON {offered, selected, mode, protocol, qr}` where `qr` is the hash of the QR bytes with the secret zeroed. Any edit to the hello makes the two prologues differ: in XXpsk3 the inviter fails at message 1, in XX the joiner fails at message 2.
3. **Message 2 (joiner):** QR mode: the inviter's static key must hash to the value in the QR (stops QR substitution and a man in the middle without the real device's key) and device id and circle id must equal the QR's. Both modes: the key binding must verify.
4. **Message 3 (inviter):** the PSK must match (Noise fails otherwise, counted as a failed attempt; 3 failures burn the code); the joiner's device id must derive from its signing key, its binding must verify, it must never have been in the circle, and its role must not be Anchor. From here the invitation is spent, whatever happens next.
5. **Reveal (joiner):** `N_R` must match the commitment. Digits: `SHA-256("FDAIE-Circle/v1/sas\0" || handshake hash || N_I || N_R)`, first 4 bytes as an integer modulo 1 000 000, shown as `123 456`.
6. **Confirmation:** both people confirm the digits. Only when the inviter has its own confirmation and the joiner's does it sign the `add` record.
7. **Welcome (joiner):** the log verifies; its circle is the QR's; the inviter in the log is an active admin with the same keys seen in the handshake; the last record adds this device with the keys and role it asked for; the epoch key is accepted only from the epoch's issuer.

## Tests mapped to the required properties

| Property | Test in `circle-pairing.test.ts` |
|---|---|
| Handshake success, same digits, signed record, log and key delivered | "pairs by QR", "pairs without a QR by digits" |
| QR substitution (wrong fingerprint) | "QR substitution" |
| Wrong PSK, attempt limit | "a device that did not read this code fails at the PSK" |
| Replay | "replay: a used code cannot pair a second device" |
| Expiry | "expiry" |
| Tampered messages | "tampered messages" (message 2, message 3, reveal, welcome) |
| Downgrade | "downgrade" (versions edited in both modes, no common version, PSK dropped, protocol swapped, newer QR format) |
| Commitment and man in the middle | "the inviter cannot change its value", "a man in the middle who relays" |
| Half-open handshakes | "a half-open handshake blocks the code for at most 30 seconds" |
| Garbage input and non-admin inviter | "refuses garbage codes and frames" |

Noise-level properties (vectors, nonce uniqueness, replayed transport messages) are in `circle-noise.test.ts`.
