# Descriptor and commitment

## Descriptor fields

| Field       | Type                                                         | Notes                                                               |
| ----------- | ------------------------------------------------------------ | ------------------------------------------------------------------- |
| `version`   | 1                                                            |                                                                     |
| `network`   | string                                                       | Network passphrase                                                  |
| `registry`  | `C...`                                                       | Registry contract ID                                                |
| `grantId`   | 32 bytes, hex                                                | Random. Public on chain                                             |
| `owner`     | `G...` or `C...`                                             | The holder                                                          |
| `auditor`   | 32 bytes, hex                                                | X25519 public key                                                   |
| `token`     | `C...`                                                       | Confidential-token contract ID                                      |
| `scope`     | `{ kind: 'ledger-range', fromLedger, toLedger, maxRecords }` | Inclusive range, at most 120,960 ledgers; up to 100 records         |
| `expiresAt` | integer                                                      | Unix seconds                                                        |
| `salt`      | 32 bytes, hex                                                | Random. Keeps private fields from being guessed from the commitment |

## Canonical encoding

The bytes are the concatenation of these parts, each prefixed by its length as a 4-byte big-endian unsigned integer, in this order:

1. the domain string `keyhole/descriptor/v1`
2. `version` as u32
3. `network` (UTF-8)
4. `registry` (UTF-8 strkey)
5. `grantId` (raw 32 bytes)
6. `owner` (UTF-8 strkey)
7. `auditor` (raw 32 bytes)
8. `token` (UTF-8 strkey)
9. `scope.kind` (UTF-8)
10. `scope.fromLedger` as u32
11. `scope.toLedger` as u32
12. `scope.maxRecords` as u32
13. `expiresAt` as u64
14. `salt` (raw 32 bytes)

## Commitment

`commitment = SHA-256( lengthPrefixed( "keyhole/commitment/v1", encodedDescriptor, ciphertextDigest ) )`

`ciphertextDigest = SHA-256( lengthPrefixed( "keyhole/envelope/v1", enc, ciphertext ) )`, where `enc` is the HPKE encapsulated key and `ciphertext` is the AEAD output, both as raw bytes.

The test vector is `test/fixtures/vectors.json` (regenerate it with `npm run gen:vectors`). Tests check that the commitment changes when any bound field changes.

## Envelope

JSON with `version` 1, `suite` `HPKE-X25519-HKDFSHA256-AES256GCM`, the readable `descriptor`, and base64 `enc` and `ciphertext`. HPKE `info` is `keyhole/hpke/v1`; the canonical descriptor is the associated data.
