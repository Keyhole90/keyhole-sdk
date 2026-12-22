# API

All exports come from `@keyhole90/keyhole-sdk`.

## Grant and sealing

| Export                                            | Role                                                  |
| ------------------------------------------------- | ----------------------------------------------------- |
| `prepareGrant(input)`                             | Validated descriptor with a random grant ID and salt  |
| `parseDescriptor(value)`                          | Validate untrusted input. Unknown fields are rejected |
| `encodeDescriptor(descriptor)`                    | Canonical bytes                                       |
| `computeCommitment(descriptor, ciphertextDigest)` | Hex commitment                                        |
| `sealDisclosure(descriptor, records)`             | Returns `{ envelope, commitment }`                    |
| `serializeEnvelope`, `parseEnvelope`              | JSON string and validation                            |
| `ciphertextDigest`, `envelopeCommitment`          | Digest and the commitment an envelope must match      |
| `generateAuditorKeyPair()`                        | X25519 key pair for HPKE                              |

## Verifying and opening

| Export                                                                       | Role                                                                               |
| ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `verifyGrant(envelope, { registry, expect, now? })`                          | Active grant that matches, without decrypting                                      |
| `openDisclosure(envelope, { registry, expect, auditorKey, adapter?, now? })` | Verify, decrypt, enforce scope, label provenance                                   |
| `auditDisclosure(envelope, options)`                                         | Same, but returns a `VerificationReport` instead of throwing for expected failures |
| `deliverDisclosure(envelope, { registry, transport, now? })`                 | Holder side: check, then send                                                      |

## Registry

| Export                                                                 | Role                               |
| ---------------------------------------------------------------------- | ---------------------------------- |
| `MemoryRegistry`, `RpcRegistry`                                        | Clients                            |
| `RegistryReader`, `RegistryWriter`, `RegistryRpc`, `TransactionSigner` | Interfaces                         |
| `decodeGrantView(scVal)`                                               | Decode the contract's `get` result |
| `CONTRACT_ERRORS`                                                      | Error code names of the contract   |

## Adapters

| Export                                     | Role                                      |
| ------------------------------------------ | ----------------------------------------- |
| `ConfidentialTokenAdapter`                 | Interface: `id`, `version`, `checkRecord` |
| `SyntheticTokenAdapter`                    | Fixture adapter with made-up data         |
| `syntheticRecordCommitment`, `parseRecord` | Fixture helpers                           |

## Constants

`DESCRIPTOR_VERSION`, `ENVELOPE_VERSION`, `ENVELOPE_SUITE`, `MAX_LEDGER_RANGE` (120,960), `MAX_RECORDS` (100), `MAX_BUNDLE_BYTES` (65,536).
