# Keyhole SDK

Keyhole lets a Stellar confidential-token holder disclose selected records to a named auditor for a specific window. This TypeScript SDK is the off-chain half: it builds the versioned grant descriptor, seals the records to the auditor's key, delivers the sealed bundle, and checks the on-chain grant before the auditor opens it. The on-chain half is [`keyhole-contract`](https://github.com/Keyhole90/keyhole-contract).

## What works today

- `prepareGrant`, canonical descriptor encoding and the commitment that goes on chain.
- `sealDisclosure` and `openDisclosure` with HPKE (RFC 9180): DHKEM(X25519, HKDF-SHA256), HKDF-SHA256, AES-256-GCM.
- `verifyGrant`, `deliverDisclosure` and `auditDisclosure`, which distinguish malformed, inaccessible, expired, revoked and unverifiable states.
- `MemoryRegistry` for local runs and `RpcRegistry` for Stellar RPC, with injectable signing and delivery.
- A synthetic token adapter that exercises the adapter interface with made-up data.
- A local demo (`npm run demo`) and a testnet script (`npm run testnet`).

## What it does not do

No real confidential-token implementation is supported yet. Records are labelled `adapter-verified` only when the configured adapter checked them independently; otherwise they are `holder-supplied`. A partial disclosure never shows that the account history is complete. See [Wave issues](wave-issues.md) for the planned adapter work.

## Where to start

| You are             | Read                                                       |
| ------------------- | ---------------------------------------------------------- |
| Learning the model  | [Concepts and worked numbers](concepts.md)                 |
| A holder            | [Holders](guides/holders.md)                               |
| An auditor          | [Auditors](guides/auditors.md)                             |
| Integrating the SDK | [Integrators](guides/integrators.md)                       |
| Looking up an API   | [API](reference/api.md)                                    |
| Contributing        | [Setup](developer/setup.md), [Wave issues](wave-issues.md) |
