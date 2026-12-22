# Changelog

This project follows [Semantic Versioning](https://semver.org). No version has
been released yet.

## Unreleased

### Added

- `prepareGrant`, canonical descriptor encoding, and commitment computation.
- HPKE-sealed disclosure envelopes (`sealDisclosure`, `openDisclosure`,
  `verifyGrant`, `deliverDisclosure`).
- `MemoryRegistry` and `RpcRegistry` clients for the Keyhole contract.
- `SyntheticTokenAdapter` plus provenance labelling and `auditDisclosure` reports.
- Local holder-to-auditor demo (`npm run demo`) with synthetic records only.

### Fixed

- `RpcRegistry.getGrant` used an invalid read-only source account, so every read
  failed with `REGISTRY_UNAVAILABLE`. It now uses the all-zero account.
- A failed confirmation poll no longer aborts a submitted transaction; polling continues.
- Malformed `grant` and `revoke` input and unparsable signer output are reported as
  `KeyholeError` before anything is sent.
- Verification accepts only an explicit `Active` status from a registry client.
- Regenerated the descriptor test vector (`test/fixtures/vectors.json`).

### Documentation

- GitBook-ready docs under `docs/` and `.gitbook.yaml`.
- `docs/wave-issues.md` and `scripts/create-issues.sh`.
- `npm run testnet` example.
