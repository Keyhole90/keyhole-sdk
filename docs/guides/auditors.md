# Auditors

## Generate a key pair

```ts
import { generateAuditorKeyPair } from '@keyhole90/keyhole-sdk';

const auditorKey = await generateAuditorKeyPair();
// Share auditorKey.publicKey (hex) with the holder over a trusted channel.
// Keep auditorKey.privateKey out of source control and logs.
```

## Open a bundle

```ts
import { auditDisclosure } from '@keyhole90/keyhole-sdk';

const { report, disclosure } = await auditDisclosure(serializedEnvelope, {
  registry, // RpcRegistry or any RegistryReader
  auditorKey,
  adapter, // optional ConfidentialTokenAdapter
  expect: { owner, token }, // what you know independently of the envelope
});
```

`expect` matters: it stops an envelope from naming its own holder and token. Without an adapter every record is labelled `holder-supplied`.

## Read the report

| `report.state` | Meaning                                                                                                               |
| -------------- | --------------------------------------------------------------------------------------------------------------------- |
| `active`       | The grant is live, matches and opened. `disclosure` holds the records.                                                |
| `expired`      | The grant reached its expiry.                                                                                         |
| `revoked`      | The holder revoked it.                                                                                                |
| `malformed`    | The envelope or a record is not well formed or too large.                                                             |
| `inaccessible` | The registry could not be reached.                                                                                    |
| `unverifiable` | Anything else: wrong network, registry, owner, token, commitment, auditor key, decryption, scope or adapter mismatch. |

The report omits amounts and parties on purpose. `completeness` is always `not-attested`: a partial disclosure cannot show that no other activity exists.

Use `openDisclosure` instead if you prefer exceptions: it throws a `KeyholeError` whose `code` names the state.
