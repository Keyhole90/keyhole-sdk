# Concepts and worked numbers

## Roles

- The **holder** owns the confidential-token records and signs registry transactions.
- The **auditor** has an X25519 key pair. The holder learns the public key through a trusted channel.
- The **registry** (`keyhole-contract`) stores the grant: owner, commitment, expiry, revocation.
- The **adapter** is the SDK's interface to a confidential-token implementation. It may check a record against evidence it gets independently.

## The grant in four steps

1. `prepareGrant` builds a descriptor: network, registry, a random grant ID, owner, auditor key, token, a ledger-range scope, expiry and a random salt.
2. `sealDisclosure` encrypts the selected records to the auditor's key. The canonical descriptor is bound as associated data. It returns the envelope and a commitment.
3. The holder registers `grant(owner, id, commitment, expires_at)` on the registry and sends the envelope over a private channel.
4. The auditor's `openDisclosure` reads the registry, requires an active grant that matches the envelope, decrypts, enforces the scope again and labels each record.

## Limits

| Limit                  | Value                                                                |
| ---------------------- | -------------------------------------------------------------------- |
| Ledger range per grant | 120,960 ledgers (`MAX_LEDGER_RANGE`), about 7 days at 5 s per ledger |
| Records per bundle     | at most 100 (`MAX_RECORDS`)                                          |
| Plaintext bundle       | at most 65,536 bytes (`MAX_BUNDLE_BYTES`)                            |

## Worked numbers

A holder grants access to ledgers 1,000 to 2,000 (inclusive):

- Span = 2,000 - 1,000 + 1 = 1,001 ledgers, below 120,960. Accepted.
- Ledgers 1,000 to 122,000 span 121,001 ledgers. Rejected as malformed.
- A record at ledger 2,001, or for another token, or between two other parties is `OUT_OF_SCOPE` when sealing, and again when opening.

The grant expires at `expiresAt = 1,800,003,600` (Unix seconds). It is `Active` at 1,800,003,599, and `Expired` at 1,800,003,600. The SDK also compares its own clock with `expiresAt` as a second check.

Amounts are decimal strings of non-negative i128 values in the token's base units. `"2500"` in a token with 7 decimals is 0.0002500.

## What is public

| On the ledger                                      | In the envelope's readable descriptor                     | Only in the ciphertext                 |
| -------------------------------------------------- | --------------------------------------------------------- | -------------------------------------- |
| Grant ID, holder, commitment, expiry, revoked flag | network, registry, token, auditor key, ledger range, salt | record IDs, amounts, parties, openings |

The descriptor is readable, so deliver the envelope over a private channel. The commitment is `SHA-256` over a domain string, the canonical descriptor and the ciphertext digest, so changing any bound field changes it.

## What the evidence can establish

- The holder authorized this commitment for this auditor and expiry.
- The envelope matches the commitment and the grant is active now.
- Records the adapter verified are labelled `adapter-verified`; all others are `holder-supplied`.
- Expiry and revocation stop future SDK delivery and opens. They cannot erase plaintext an auditor already decrypted.
