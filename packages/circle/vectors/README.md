# Noise test vectors

`noise-vectors.json` holds the vectors for the suites FDAIE Circle uses (`25519_ChaChaPoly_SHA256` with patterns NN, XX, KK and the psk variants NNpsk0, NNpsk2, XXpsk3, KKpsk0, KKpsk2), copied without modification from two independent implementations. Each vector keeps its original fields and gains one field, `source`. Used only by `__tests__/circle-noise.test.ts`; nothing here is shipped in the app.

| Source | File and hash of the full original | Vectors taken | Licence |
|---|---|---|---|
| cacophony (Haskell), https://github.com/haskell-cryptography/cacophony | `vectors/cacophony.txt`, SHA-256 `3bde7c09a6f349ee11c825c50fcc02649f8f02a47c857a459206b357f9386cae` (identical copy in snow's `tests/vectors/cacophony.txt`) | 8 | Unlicense (public domain dedication), `LICENSE-cacophony` |
| snow (Rust), https://github.com/mcginty/snow | `tests/vectors/snow.txt`, SHA-256 `69da433305fd045f6c9f01b656662a389d022688986fd39fbe7af009cd402fd3` | 3 (NN, XX, KK; snow has no psk vectors for these patterns) | Apache-2.0 OR MIT; MIT chosen, `LICENSE-snow-MIT` |

Downloaded 2027-01-01 from the `master` branch of cacophony and the `main` branch of snow. To refresh, download both files again, check their hashes, and filter by `protocol_name`.
