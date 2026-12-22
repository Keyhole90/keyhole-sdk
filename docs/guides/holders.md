# Holders

## Disclose records to an auditor

```ts
import {
  RpcRegistry,
  deliverDisclosure,
  prepareGrant,
  sealDisclosure,
} from '@keyhole90/keyhole-sdk';

const descriptor = prepareGrant({
  network, // network passphrase
  registry, // keyhole-contract ID
  owner, // your G... address
  auditor, // auditor X25519 public key, hex, obtained over a trusted channel
  token, // confidential-token contract ID
  scope: { fromLedger: 1_000, toLedger: 2_000 },
  expiresAt: Math.floor(Date.now() / 1000) + 3_600,
});

const { envelope, commitment } = await sealDisclosure(descriptor, records);
await registry.grant({
  owner,
  grantId: descriptor.grantId,
  commitment,
  expiresAt: descriptor.expiresAt,
});
await deliverDisclosure(envelope, { registry, transport });
```

`registry` is an `RpcRegistry` with a signer for `owner`. `transport` is your private delivery channel. `deliverDisclosure` checks that the grant is registered, matches and is active immediately before it hands the envelope to the transport.

## Revoke

```ts
await registry.revoke(owner, descriptor.grantId);
```

After revocation `deliverDisclosure` refuses and the auditor's SDK refuses to open. An auditor who already opened the bundle keeps what they saw.

## Rules the SDK enforces

- Every record must be for the descriptor's token, inside the ledger range, and a transfer of the owner.
- No duplicate record IDs, at most `maxRecords` records, at most 64 KiB of plaintext.
- Sealing is randomized: a re-sealed bundle has a different commitment and needs a new grant.

## What is public

Registering a grant publishes the grant ID, your address, the commitment and the expiry. The descriptor travels inside the envelope in readable form; treat the transport as confidential. The demo (`npm run demo`) prints the public registration so you can see it.
