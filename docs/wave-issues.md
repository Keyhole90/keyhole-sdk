# Wave issues

Open tasks, each sized for one contributor in a one-week Wave sprint.
Points: Trivial 100, Medium 150, High 200.

Every task starts from the same setup and must keep CI green:

```sh
npm ci
npm run typecheck && npm run lint && npm run format:check && npm test && npm run build && npm run demo
```

`scripts/create-issues.sh` turns each `## ` section of this page into a GitHub
issue, so keep the layout: a commit-style title, the `Complexity` and `Type`
lines, then `### Summary`, `### Acceptance Criteria` and `### Tech Stack`.

---

## feat(adapter): evaluate one pinned upstream confidential-token implementation

- Complexity: High
- Type: feature

### Summary

The SDK ships a synthetic adapter only. Integrators need to know which
disclosure, ownership, key and proof interfaces a real confidential-token
implementation exposes before any support is claimed.

Pin one upstream release (for example the OpenZeppelin Stellar confidential
token) and read its contract interface and events. Publish a compatibility
matrix (supported, partial, unsupported) in `docs/reference/compatibility.md`.
Add an adapter for the `ConfidentialTokenAdapter` interface only for records
whose evidence can be checked independently of the holder. Everything else
stays `holder-supplied`.

Affected files: `src/adapter.ts`, `src/index.ts`, `docs/reference/compatibility.md`
(new), `test/adapter.test.ts` (new), `README.md`.

Test command: `npm test`

### Acceptance Criteria

- [ ] The matrix names the pinned version and links the source of each claim.
- [ ] A new adapter, if added, never labels a record `adapter-verified` without independent evidence, and a test covers the `mismatch` and `unsupported` paths.
- [ ] The synthetic adapter and its tests are unchanged and still pass.
- [ ] No keys, balances or openings from a real deployment are committed.

### Tech Stack

TypeScript, `@stellar/stellar-sdk`, vitest.

## feat(report): versioned, documented verification report schema

- Complexity: Medium
- Type: feature

### Summary

`auditDisclosure` returns a `VerificationReport` that CI jobs and UIs will
parse. Its shape is not versioned or documented field by field.

Add a `schemaVersion: 1` field, export a JSON Schema for the report, document
each field and each `VerificationState` in `docs/reference/report.md`, and
validate real reports against the schema in tests (active with synthetic
verified and holder-supplied records, expired, revoked, malformed,
inaccessible, unverifiable).

Affected files: `src/report.ts`, `docs/reference/report.md` (new),
`docs/schemas/report.schema.json` (new), `test/report.test.ts` (new).

Test command: `npm test`

### Acceptance Criteria

- [ ] Every state is produced by a test and validates against the schema.
- [ ] The report contains no amounts, parties or keys; a test asserts this.
- [ ] The README links the reference page.
- [ ] CHANGELOG records the new field.

### Tech Stack

TypeScript, JSON Schema, vitest.

## test(vectors): independent verifier for the descriptor test vectors

- Complexity: Medium
- Type: test

### Summary

`test/fixtures/vectors.json` pins the canonical descriptor bytes and the
commitment, but only the TypeScript code checks it. A second implementation
shows that another client can compute the same commitment.

Write a small standalone verifier in Python or Rust under `tools/verify-vectors/`
that reads the vector file, rebuilds the length-prefixed encoding and the
SHA-256 commitment from the specification in `docs/reference/descriptor.md`, and
exits non-zero on a mismatch. Run it in CI.

Affected files: `tools/verify-vectors/` (new), `docs/reference/descriptor.md`,
`.github/workflows/ci.yml`.

Test command: `python3 tools/verify-vectors/verify.py` (or `cargo run` for a Rust verifier)

### Acceptance Criteria

- [ ] The verifier uses only the standard library (or documented, pinned dependencies).
- [ ] CI fails if the verifier output differs from the vector file.
- [ ] The specification page lists the field order and the domain strings.

### Tech Stack

Python 3 or Rust, SHA-256.

## feat(registry): watch a grant for revocation through Stellar RPC events

- Complexity: Medium
- Type: feature

### Summary

`RpcRegistry.getGrant` reads the grant on demand. A holder-side service that
delivers bundles also wants to learn quickly that a grant was revoked.

Add `watchGrant(grantId, onChange, options)` to `RpcRegistry`. It polls RPC
`getEvents` for the registry's `revoked` event for that ID, calls `onChange`
once, and stops through an `AbortSignal`. It must not hardcode an RPC URL and
must report an RPC failure as `REGISTRY_UNAVAILABLE`.

Affected files: `src/registry.ts`, `src/index.ts`, `test/registry.test.ts`.

Test command: `npm test`

### Acceptance Criteria

- [ ] A fake `RegistryRpc` test covers a revocation, no event, an RPC error and an abort.
- [ ] The poll interval and start ledger are options with documented defaults.
- [ ] No timers are left running after abort (checked with fake timers).
- [ ] README API table lists the new method.

### Tech Stack

TypeScript, `@stellar/stellar-sdk` `rpc.Server.getEvents`, vitest.

## feat(signer): wallet-backed TransactionSigner with a documented example

- Complexity: Medium
- Type: feature

### Summary

`RpcRegistry` takes an injectable `TransactionSigner`. Integrators who hold keys
in a wallet need a worked example that does not place secrets in code.

Add `fromKeypairSigner(keypair)` for scripts and tests, and an example under
`examples/signer/` that shows how to wrap a browser or hardware wallet's
`signTransaction` into a `TransactionSigner`, including the hash check the
client already performs on the signed result.

Affected files: `src/registry.ts`, `src/index.ts`, `examples/signer/`,
`docs/guides/holders.md`, `test/registry.test.ts`.

Test command: `npm test`

### Acceptance Criteria

- [ ] The helper rejects a signer whose public key is not the grant owner.
- [ ] A test signs a real transaction XDR and the client accepts it.
- [ ] The example reads no secret from a file or argument; it takes a function.
- [ ] Docs explain that only source-account authorization is supported.

### Tech Stack

TypeScript, `@stellar/stellar-sdk` `Keypair`, vitest.

## test(testnet): opt-in CI job that runs the testnet script

- Complexity: Medium
- Type: test

### Summary

`npm run testnet` registers, reads and revokes a grant on Stellar testnet with a
throwaway key. It is run by hand. An opt-in job keeps it from rotting.

Add a `workflow_dispatch` workflow that takes the registry contract ID as an
input, runs the script, and fails with a readable message when Friendbot or RPC
is unavailable. It must never run on pull requests and must not need a secret.

Affected files: `.github/workflows/testnet.yml` (new), `examples/testnet/run.ts`,
`docs/developer/setup.md`.

Test command: `KEYHOLE_REGISTRY_ID=C... npm run testnet`

### Acceptance Criteria

- [ ] The workflow runs only on `workflow_dispatch`.
- [ ] It generates and funds a fresh key at run time; nothing is stored.
- [ ] A Friendbot or RPC outage is reported as a skip with a reason, not a code error.
- [ ] Setup docs describe the workflow and its input.

### Tech Stack

GitHub Actions, TypeScript, Stellar testnet, Friendbot.

## docs(demo): metadata exposure table printed by the demo

- Complexity: Trivial
- Type: docs

### Summary

The demo prints what is public on chain. Reviewers and new contributors should
see in one place what an observer learns and what stays private.

Make `npm run demo` print a short table after the grant: public fields
(grant ID, holder, commitment, expiry) and private fields (scope, records,
salt, auditor key). Match it in `docs/guides/holders.md` and state that all
amounts are synthetic fixtures.

Affected files: `examples/auditor/demo.ts`, `docs/guides/holders.md`, `README.md`.

Test command: `npm run demo`

### Acceptance Criteria

- [ ] The demo output lists each public and each private field.
- [ ] The README quick start matches the output.
- [ ] No private key or plaintext amount appears in the "public" table.

### Tech Stack

TypeScript, `tsx`.
