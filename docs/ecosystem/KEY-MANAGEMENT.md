# FDAIE Circle: key management

Code: `packages/circle/keystore.ts`, `keystore-native.ts`, `epoch.ts`; Kotlin `modules/ponto/android/src/main/java/expo/modules/ponto/circle/CircleKeystoreModule.kt`; bridge `modules/ponto/circle.ts`. Tests: `circle-log.test.ts`, `circle-recovery.test.ts` (native bridge with a fake module), `circle-epoch.test.ts`. Kotlin check: `scripts/kotlin/check-circle.sh`. Status words as in [ARCHITECTURE-DECISIONS](ARCHITECTURE-DECISIONS.md).

| Item | Status |
|---|---|
| `IdentityKeyStore` interface with no clear import or export | Implemented, Tested |
| In-memory store (tests, web preview) | Implemented, Tested |
| Android Keystore store: AES-256-GCM wrapping key, StrongBox first | Implemented; Kotlin compiles against the Android classes (public SDK members only); not run on a phone |
| Security level reported (StrongBox, TEE, software) | Implemented; not run on a phone |
| Key rotation with a stable device id | Implemented, Tested |
| Epoch keys: fresh per epoch, pairwise distribution, issuer rule | Implemented, Tested |
| Keyring persistence on the device | Planned (Phase 2: wrapped by the same Keystore key, never in clear storage) |
| User authentication bound to key use | Planned (decision pending: it would stop background sync) |

## Device secret on Android

Why not keep Ed25519 and X25519 keys inside the Keystore: see [ADR-C4](ARCHITECTURE-DECISIONS.md#adr-c4-device-secrets-wrapped-by-an-android-keystore-key-not-stored-in-the-keystore).

What the native module does (`CircleKeystore` object in Kotlin):

1. On first use it generates `fdaie_circle_wrap_v1`, an AES-256 key in `AndroidKeyStore` with GCM, no padding and randomised encryption required. On Android 9 or later it asks for StrongBox (`setIsStrongBoxBacked(true)`) and falls back to the default (TEE or software) on `StrongBoxUnavailableException` or a provider error.
2. `create(alias, length)` draws the secret from `SecureRandom`, encrypts it with the wrapping key and associated data `fdaie-circle/v1/<alias>` (the Keystore chooses the IV), stores `v1.<iv>.<ciphertext>` in the private preferences file `fdaie_circle`, and wipes the clear bytes. It never overwrites an existing alias.
3. `unwrap(alias)` decrypts and returns the secret in Base64 to JavaScript; `null` if missing or not decryptable.
4. `info()` reports the level from `KeyInfo.getSecurityLevel()` on Android 12 and later, or `isInsideSecureHardware()` before that.
5. `randomBytes(n)` gives 1 to 4096 bytes from `SecureRandom`; `deviceRandom()` in TypeScript refuses output of 32 or more identical bytes.

Register the module (not done in this change, per the brief): add this line to the `android.modules` list in `modules/ponto/expo-module.config.json`:

```json
"expo.modules.ponto.circle.CircleKeystoreModule"
```

Until then `CircleKeystore` is `null`, `nativeKeyStore()` returns `null`, and the screen falls back to the in-memory store and says so ("Só na memória").

### What this protects, and what it does not

- The Keystore key cannot be exported; on StrongBox or TEE it never exists outside secure hardware. A copy of the app's files (backup, rooted file access while the phone is off) gives only the wrapped secret, which no other phone can decrypt. A wrapped secret restored onto another phone reads as missing.
- While the app uses the identity, the **clear secret is in the app's memory** (JavaScript strings and byte arrays; JavaScript cannot guarantee that every copy is erased). Malware with code execution inside the app process, or a compromised OS, can read it. This is the honest limit of "never exported": no API of this project exports the identity keys, the recovery kit does not contain them, but the process that uses them holds them.
- The wrapping key is not bound to user authentication, so the app can sign and sync without the person unlocking it each time. Binding it (`setUserAuthenticationRequired`) or requiring an unlocked device (`setUnlockedDeviceRequired`, Android 9 and later) is a Phase 2 decision because both stop background sync.
- HarmonyOS 4.2 on the Mate 60 (China) and similar phones: AndroidKeyStore behaviour on HarmonyOS is not documented here and has not been tested. The level shown to the person is whatever `KeyInfo` reports.

## Rotation

- **Device keys:** `rotateIdentity()` creates a new secret under a new alias, keeping the device id. The device appends `rotate-keys` signed with its old key (new epoch), then removes the old alias. Old static keys can no longer open KK sessions (tested).
- **Epoch keys:** a new epoch starts on every revocation, device key rotation, recovery, or explicit `epoch` record. The new key is random, not derived, so no device removed earlier can compute it.
- **Recovery key:** retired automatically after a restore; a new kit should be made ([RECOVERY](RECOVERY.md)).

## Epochs and distribution

[ADR-C3](ARCHITECTURE-DECISIONS.md#adr-c3-one-circle-key-per-epoch-sent-pairwise-over-kk-no-mls) and [CRYPTOGRAPHIC-PROTOCOL](CRYPTOGRAPHIC-PROTOCOL.md#epoch-keys). Recipients are the active members other than the issuer; a revoked device is not a recipient, is refused as a KK peer in both directions, and refuses the key itself once it has the log that revokes it (tested in "after revocation").

## Revocation is not erasure

Revoking a device stops it from receiving anything new: new epoch keys, new sessions, new log records from others. It cannot remove what the device already holds: the data and epoch keys it had before revocation remain readable on it, for as long as someone has the phone and can unlock it. There is no honest way to wipe a phone that does not come back online. If a phone is lost, revoke it and treat everything it could read up to that moment as exposed.
