# Architecture and tests

| Path                                                  | Role                                               |
| ----------------------------------------------------- | -------------------------------------------------- |
| `src/descriptor.ts`                                   | Descriptor, canonical encoding, commitment         |
| `src/disclosure.ts`                                   | Seal, verify, open, deliver, envelope parsing      |
| `src/registry.ts`                                     | `MemoryRegistry`, `RpcRegistry`, decoding of `get` |
| `src/adapter.ts`                                      | Adapter interface, records, synthetic adapter      |
| `src/report.ts`                                       | `auditDisclosure` and report states                |
| `src/validate.ts`, `src/encoding.ts`, `src/errors.ts` | Input checks, byte helpers, error codes            |
| `test/`                                               | Unit tests with synthetic data                     |
| `examples/auditor/demo.ts`                            | Local demo                                         |
| `examples/testnet/run.ts`                             | Testnet script                                     |

## Design

- HPKE base mode does not authenticate the sender. Authenticity comes from the registry: the owner authorized a commitment to this exact descriptor and ciphertext, and nothing opens unless it matches.
- The scope is checked when sealing and again after decryption, because the holder chose the contents.
- Every parser rejects unknown fields and out-of-range values.

## What the tests cover

Descriptor encoding against a published vector and commitment sensitivity for each bound field; out-of-scope records; the wrong auditor key; a mismatched network or registry; modified envelope data; an unavailable registry; expired and revoked grants; the RPC client against a fake `RegistryRpc`; provenance labels from the synthetic adapter.
