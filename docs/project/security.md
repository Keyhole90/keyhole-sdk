# Security Policy

## Supported versions

Security fixes are accepted against the latest commit on the default branch until a tagged release exists.

## Reporting a vulnerability

Please **do not** open a public GitHub issue for security problems.

Use GitHub Security Advisories on this repository ("Security" tab → "Report a vulnerability"), or contact the maintainers privately. Include impact, a local/testnet reproduction, and versions if known. We aim to acknowledge reports within a few business days.

## Handling keys

- Auditor X25519 private keys and holder signing keys stay with the integrator. Never commit them, never log them, never accept them as CLI flags from this package.
- Envelope delivery is the integrator's private channel. The sealed JSON still contains a readable descriptor — treat the transport as confidential.
- `MemoryRegistry` performs no authorization and is for tests/demos only.
- Revocation and expiry stop future SDK opens and delivery checks. They do not erase plaintext already decrypted.

## Fixtures

Committed fixtures use synthetic addresses, amounts and openings. They are not real audit records and contain no production secrets.
