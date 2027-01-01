# FDAIE Circle: recovery without an account

Code: `packages/circle/recovery.ts`. Tests: `__tests__/circle-recovery.test.ts`. Decision: [ADR-C6](ARCHITECTURE-DECISIONS.md#adr-c6-recovery-kit--encrypted-file-plus-12-word-phrase-no-device-key-in-it). Status words as in [ARCHITECTURE-DECISIONS](ARCHITECTURE-DECISIONS.md).

| Item | Status |
|---|---|
| Recovery kit: file plus 12-word BIP39 phrase (English or Portuguese list) | Implemented, Tested |
| Argon2id parameter set `argon2id-v1`, versioned, named in the file | Implemented, Tested (slow test, `CIRCLE_SLOW=1`) |
| Restore round trip: new device added, lost devices revoked, kit retired, new epoch | Implemented, Tested |
| Refusal of wrong phrase, bad checksum, tampered header or ciphertext, unknown parameters, other versions | Implemented, Tested |
| Recovery screens (make a kit, restore) | Planned |
| Argon2id time and memory on a phone | Not measured (see below) |

## What a kit is

- **The file** (JSON, saved wherever the person chooses): header `{format: "fdaie-circle-recovery", v: 1, circle, createdAt, kdf, salt, aead: "xchacha20poly1305", nonce, wordlist}` and `ciphertext`. The plaintext holds the circle log (including the record that registers this kit's recovery key), the epoch keys this device held, and the recovery key's 32-byte Ed25519 seed. The header is the associated data.
- **The phrase:** 12 words encoding 128 random bits with the BIP39 checksum. Shown once, never stored by the app.
- The key: `Argon2id(password = the 16 entropy bytes, salt = 16 random bytes, set from the header)`, 32 bytes.
- **Not in the kit:** any device identity key. The restored phone gets new keys.

Both parts are needed: the file alone is encrypted, the phrase alone decrypts nothing.

## Parameters

| Set | Memory | Passes | Lanes | Notes |
|---|---|---|---|---|
| `argon2id-v1` | 64 MiB | 3 | 1 | RFC 9106 second recommended option with one lane (JavaScript runs one thread). |

A reader accepts only known sets, so a tampered file cannot lower the cost; sets named `test-*` exist only for unit tests and the app never accepts them.

Measured on the audit machine: about 0.5 s for one derivation with the packages as native ES modules in Node 22, and about 18 s under the Babel transform that jest-expo applies. On a phone the JavaScript runs in Hermes, which has no JIT, so the time may be far longer than either. **Not measured on a phone.** Before the recovery screens ship: measure on the slowest target phone; if it takes more than about 30 s, add a set `argon2id-v2` with lower memory, or run Argon2id natively in Kotlin through a maintained library, and keep `v1` readable. With 128 bits of entropy in the phrase, brute force is infeasible even with low Argon2id costs; Argon2id is there as defence in depth and for a later optional passphrase.

## Restore

`restoreFromKit()` on a phone with a fresh identity:

1. Decrypts the file with the phrase and verifies the log.
2. Checks that the kit's recovery key is still active in that log (a retired or replaced kit is refused).
3. The recovery key signs an `add` for the new phone with `admin` and `sync`.
4. The recovery key signs a `revoke` (reason `recovery`) for every other active device, or only the ones chosen.
5. The new phone becomes the Anchor if none is left.
6. The new phone retires the used recovery key (`recovery-key-revoke`): its phrase has just been typed on a device.
7. The new phone appends an `epoch` record and issues the key of the new epoch; old epoch keys stay in the keyring to read old data.

Afterwards the person should make a new kit. Restore is for losing every device. If any device of the circle still works, pair the new phone from it instead: a restore from an older file would fork the log (Phase 1 refuses forks; Phase 2 must reconcile).

## Limits

- Someone with both the file and the phrase can restore the circle and revoke the person's devices. Keep them apart.
- A kit made before devices were added does not know those devices; restoring from it revokes only the devices it knows.
- A kit does not contain data, only keys and the log. Data comes back through sync (Phase 2) from wherever encrypted copies exist.
