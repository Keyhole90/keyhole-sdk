# Keyhole SDK

Scoped, time-limited auditor disclosure for Stellar confidential tokens: grant descriptors, HPKE-sealed envelopes, and registry verification.

[![CI](https://github.com/Keyhole90/keyhole-sdk/actions/workflows/ci.yml/badge.svg)](https://github.com/Keyhole90/keyhole-sdk/actions/workflows/ci.yml)

## Why it matters for Stellar

Confidential tokens conceal balances and amounts. When an auditor needs a bounded window of activity, the holder registers a commitment on the [`keyhole-contract`](https://github.com/Keyhole90/keyhole-contract) registry and delivers a sealed bundle privately. This SDK builds the versioned descriptor, seals records to the auditor's X25519 key (HPKE), checks the live grant, and opens the envelope only when party, commitment, and status match.

This is a **Stellar Wave** drop-in library ([drips.network/wave](https://drips.network/wave/stellar)): bring your own RPC, keys, and delivery channel.

## Status

Version 0.1.0 (unreleased). Working: `prepareGrant`, `sealDisclosure`, `verifyGrant`, `openDisclosure`, `deliverDisclosure`, `auditDisclosure`, a synthetic token adapter, in-memory and RPC registry clients, a local demo and a testnet script. 68 unit tests cover the descriptor encoding, scope enforcement, the wrong auditor key, a mismatched network or registry, modified envelope data, an unavailable registry, expired and revoked grants, and the RPC client against a fake RPC. Planned work (upstream confidential-token adapters and more) is in [docs/wave-issues.md](docs/wave-issues.md).

## Install

Requires Node 22+. The package is not published to npm yet; build from source (the import name below is the package name used in `package.json`):

```sh
git clone https://github.com/Keyhole90/keyhole-sdk
cd keyhole-sdk
npm install
npm run build
```

```ts
import {
  prepareGrant,
  sealDisclosure,
  openDisclosure,
  MemoryRegistry,
  generateAuditorKeyPair,
} from '@keyhole90/keyhole-sdk';
```

## 5-minute quick start (local demo)

No network and no keys on disk:

```sh
npm install
npm run demo
```

The demo grants access to synthetic records, opens the bundle as the auditor, then revokes and shows delivery blocked. See [examples/auditor/demo.ts](examples/auditor/demo.ts).

## API reference

| Entry point                                            | Role                                                             |
| ------------------------------------------------------ | ---------------------------------------------------------------- |
| `prepareGrant(input)`                                  | Build a validated descriptor with random `grantId` and `salt`.   |
| `computeCommitment(descriptor, ciphertextDigest)`      | Hex commitment for the on-chain `grant` call.                    |
| `sealDisclosure(descriptor, records)`                  | HPKE-seal records; returns `{ envelope, commitment }`.           |
| `verifyGrant(envelope, options)`                       | Check registry grant, parties, commitment, expiry.               |
| `openDisclosure(serialized, options)`                  | Verify, decrypt, optionally label provenance via an adapter.     |
| `deliverDisclosure(envelope, { registry, transport })` | Refuse delivery unless the grant is active.                      |
| `generateAuditorKeyPair()`                             | X25519 key pair for HPKE.                                        |
| `MemoryRegistry` / `RpcRegistry`                       | In-process fake or Soroban RPC client.                           |
| `SyntheticTokenAdapter`                                | Fixture adapter that verifies holder-supplied openings.          |
| `auditDisclosure(...)`                                 | Structured verification report (scope, provenance, grant state). |

### Configuration

| Input                           | Meaning                                              |
| ------------------------------- | ---------------------------------------------------- |
| `network`                       | Network passphrase (must match registry deployment)  |
| `registry`                      | Keyhole contract ID (`C...`)                         |
| `owner` / `token`               | Holder and confidential-token contract IDs           |
| `auditor`                       | Auditor X25519 public key (hex)                      |
| `scope.fromLedger` / `toLedger` | Inclusive ledger range (max span `MAX_LEDGER_RANGE`) |
| `expiresAt`                     | Unix seconds; grant expired at `now >= expiresAt`    |
| RPC URL / signer                | Injected into `RpcRegistry` — never hardcoded        |

Signing and envelope delivery are injectable (`TransactionSigner`, `EnvelopeTransport`). Secrets come from env vars or your key store; see `.env.example`.

## Public metadata vs private data

| Public (ledger / envelope cleartext)                                                                      | Private (ciphertext only)                     |
| --------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| Grant ID, owner, commitment, expiry, revoked                                                              | Record IDs, amounts, openings, counterparties |
| Descriptor fields inside the envelope JSON (network, registry, auditor pubkey, token, ledger range, salt) | Auditor private key                           |
| Event topics for `granted` / `revoked`                                                                    | Holder master keys                            |

Fixtures and tests use synthetic addresses and amounts. They never embed real balances, personal data, or decryption secrets.

**Evidence limits.** Provenance is `adapter-verified` or `holder-supplied`. Partial disclosure never attests that the account history is complete (`completeness: 'not-attested'`).

## Compatibility

| Component              | Version                                   |
| ---------------------- | ----------------------------------------- |
| Node                   | ≥ 22 (CI uses 24)                         |
| `@stellar/stellar-sdk` | 17.5.0                                    |
| `@hpke/core`           | 1.10.1                                    |
| Companion contract     | `keyhole-contract` 0.1.x (soroban-sdk 30) |

## Security notes

- HPKE base mode does not authenticate the sender; authenticity is the on-chain owner-authorized commitment.
- Expiry/revocation block future SDK delivery and opens; they do not erase plaintext already delivered.
- Use a dedicated testnet key with `RpcRegistry`. Never commit `.env` files or private keys.

## Testnet verification

`npm run testnet` was run against a `keyhole-contract` 0.1.0 build deployed on Stellar testnet (protocol 30) with a throwaway Friendbot-funded key. It registered a grant, read it through `RpcRegistry`, delivered and opened the bundle as the auditor (report `active`), revoked it, and saw the report change to `revoked`. The deployed contract is not maintained and no deployment address is published; deploy your own (see the contract docs). CI runs only the local checks.

## Limitations

- No real confidential-token implementation is supported yet. The adapter interface is exercised by a synthetic fixture only; records are `adapter-verified` only when a configured adapter checked them independently.
- HPKE base mode does not authenticate the sender. Authenticity comes from the owner-authorized commitment on the registry.
- Signing supports source-account authorization (the signer must be the grant owner).
- A scope is an explicit inclusive ledger range with fixed limits (120,960 ledgers, 100 records, 64 KiB).
- Partial disclosure cannot attest that account history is complete.
- The package is not published to npm.

## Related projects

The [OpenZeppelin confidential token for Stellar](https://docs.openzeppelin.com/stellar-contracts/tokens/confidential/confidential) gives each account an auditor key and a zero-knowledge selective disclosure flow. Keyhole is complementary: it records a time-limited, revocable permission for sealed bundles of records on a registry, and checks it before an auditor opens a bundle. Registering a Keyhole grant makes the holder, the commitment and the expiry public, while OpenZeppelin disclosures are designed to leave no on-chain trace and prove the disclosed value. Choose Keyhole when a public, revocable authorization record is what you need.

## Documentation

GitBook-ready docs live in [docs/](docs/README.md) (table of contents: [docs/SUMMARY.md](docs/SUMMARY.md)).

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Backlog: [docs/wave-issues.md](docs/wave-issues.md).

## Maintainer

Maintained by [Keyhole90](https://github.com/Keyhole90).

<a href="https://github.com/Keyhole90/keyhole-sdk/graphs/contributors"><img src="https://contrib.rocks/image?repo=Keyhole90/keyhole-sdk" alt="Contributors" /></a>

## License

Apache-2.0. See [LICENSE](LICENSE).
