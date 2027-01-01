# FDAIE Circle: device identity and the circle log

Code: `packages/circle/identity.ts`, `keystore.ts`, `log.ts`. Tests: `__tests__/circle-log.test.ts`. Status words as in [ARCHITECTURE-DECISIONS](ARCHITECTURE-DECISIONS.md).

| Item | Status |
|---|---|
| Per-device Ed25519 signing key and X25519 static key | Implemented, Tested |
| Device id from the first signing key, stable across rotations | Implemented, Tested |
| Key binding signature (static key belongs to the signing key) | Implemented, Tested |
| 30-digit fingerprint for people to compare | Implemented, Tested |
| Signed, hash-chained circle log with authority rules | Implemented, Tested |
| Roles Anchor, Personal, Compute, Companion, Storage and capabilities | Implemented, Tested |
| Rename, role change, revoke, history, key rotation (as log records) | Implemented, Tested; only list and history are in the Phase 1 screen |
| Fork resolution between two admins writing at once | Planned (Phase 2) |
| Any of the above on a phone | Not verified on hardware |

## Keys

Each device holds one 64-byte secret created inside its key store ([KEY-MANAGEMENT](KEY-MANAGEMENT.md)): bytes 0 to 31 are the Ed25519 seed, bytes 32 to 63 the X25519 secret key.

- **Signing key (Ed25519, RFC 8032):** signs log records, the key binding and, later, sync operations.
- **Static key (X25519, RFC 7748):** the Noise static key for pairing (XX, XXpsk3) and sessions (KK).
- **Device id:** `SHA-256("FDAIE-Circle/v1/device-id\0" || first signing public key)`, first 16 bytes, 32 lower-case hex digits. It is fixed when the device is created and kept when keys rotate; the log says which keys are current. This supersedes `docs/ecossistema/ECOSSISTEMA.md` 4.1 only by adding the domain label.
- **Key binding:** `Ed25519(signing key, "FDAIE-Circle/v1/key-binding\0" || device id || signing public key || static public key)`. Without it, a log entry could pair one device's signing key with another device's static key.
- **Fingerprint:** `SHA-256("FDAIE-Circle/v1/fingerprint\0" || signing key || static key)`, six groups of 5 digits (each group is 5 bytes read as an integer, modulo 100 000), like a safety number. Shown in "Os meus dispositivos" and in the pairing summary.

The `DeviceIdentity` class keeps the secret in private fields. It offers `sign()` and, for the Noise engine only, `noiseStatic()`; there is no function that serialises or exports the secret. `wipe()` overwrites the copies it holds (JavaScript cannot guarantee that no other copy exists in memory; see [THREAT-MODEL](THREAT-MODEL.md)).

## Circle log

An append-only list of records. Each record:

| Field | Meaning |
|---|---|
| `v` | Record format, 1 |
| `circle` | Circle id, 16 random bytes in hex, chosen at genesis |
| `seq` | Position, from 0 |
| `prev` | SHA-256 record hash of the previous record, null at genesis |
| `epoch` | Epoch in force after this record |
| `at` | Author's clock in ms (informative; order comes from the chain) |
| `author`, `authorKind` | Device id or recovery key id; `device` or `recovery` |
| `body` | One of the record types below |
| `sig` | Ed25519 signature by the author's current key over `"FDAIE-Circle/v1/log-record\0" || canonical JSON of the record without sig` |

Record hash: `SHA-256("FDAIE-Circle/v1/record-hash\0" || canonical JSON of the whole record)`. Canonical JSON (`bytes.ts`): object keys sorted, no whitespace, integers only, strings as `JSON.stringify` writes them; a parser refuses anything not already canonical (duplicate keys, floats, spacing), so two implementations cannot disagree on the signed bytes.

### Record types and who may write them

| Type | Author | Effect | New epoch |
|---|---|---|---|
| `genesis` | the Anchor itself | circle id, first member (role Anchor, admin) | starts at 1 |
| `add` | an admin device, or an active recovery key (which may only add an admin) | new member with keys, role, capabilities, binding; device id must derive from the key; ids and keys are never reused | no |
| `update` | an admin device | name, role, capabilities; keys cannot change here | no |
| `rotate-keys` | the device itself, signed with its old key | new signing and static keys with a new binding | yes |
| `revoke` | an admin device, a recovery key, or the device itself | member becomes inactive forever | yes |
| `epoch` | an admin device | nothing else; used after recovery and for scheduled rotation | yes |
| `recovery-key` | an admin device | registers a recovery key ([RECOVERY](RECOVERY.md)) | no |
| `recovery-key-revoke` | an admin device or the key itself | retires it | no |

Invariants checked on every record: the chain links, `seq` increases by one, the epoch is exactly what the type requires, the author is active, the signature is valid with the author's current key, there is at most one active Anchor and the Anchor is an admin, and at least one active admin remains. Unknown fields are refused. `verifyLog(records, { expectedGenesis })` replays the chain from the pinned genesis; `extendLog` also refuses a received log that is shorter than or differs from the local one (rollback or fork).

### Roles and default capabilities

| Role | Meaning | Default capabilities |
|---|---|---|
| Anchor | the device that created the circle; exactly one active | admin, sync |
| Personal | a phone or tablet in daily use | sync |
| Compute | a stronger device that runs models for others | inference, sync |
| Companion | a watch or other small device | none |
| Storage | a device that keeps copies | storage, sync |

Capabilities are `admin`, `sync`, `inference`, `storage`, `relay`; an admin may change them with `update`.

### Device management mapped to records

List: active and revoked members of the verified state. Rename and role: `update`. Revoke: `revoke`. History: `state.history` (one entry per record). Key rotation: `rotateIdentity()` in `keystore.ts` creates a new secret under a new alias with the same device id; the device appends `rotate-keys` and then removes the old alias.
