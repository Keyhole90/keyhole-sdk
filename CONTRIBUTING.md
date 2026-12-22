# Contributing

Thanks for helping holders disclose confidential-token activity to auditors safely.

## Setup

```sh
npm install
npm run typecheck && npm run lint && npm test
```

Node 22 or later is required (CI uses Node 24).

## Workflow

1. Pick an issue (see `docs/wave-issues.md`) and comment that you are working on it.
2. Branch from `main`, make focused commits using Conventional Commits (`feat:`, `fix:`, `docs:`, `test:`, `chore:`, `ci:`).
3. Add or update tests. Prefer `MemoryRegistry` and synthetic adapters; inject fakes for RPC.
4. Run typecheck, lint, format check, test, build, and demo locally.
5. Open a pull request that says `Closes #<issue>`.

## Rules

- No secrets, real balances, personal data, or decryption keys in code, tests, fixtures, or logs.
- Never hardcode RPC URLs or accept secrets as CLI arguments.
- Keep descriptor / commitment encoding backwards compatible, or bump the version and document it.
- Label adapter provenance honestly (`adapter-verified` vs `holder-supplied`).

## Before opening a pull request

```sh
npm run typecheck
npm run lint
npm run format:check
npm test
npm run build
npm run demo
```
