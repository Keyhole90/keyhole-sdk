# Integrators

## Registry clients

| Client           | Use                                                                                                                |
| ---------------- | ------------------------------------------------------------------------------------------------------------------ |
| `MemoryRegistry` | Tests and demos. It follows the contract's rules but performs no authorization. Never use it as evidence.          |
| `RpcRegistry`    | Stellar RPC. Reads simulate `get`; writes build, simulate, sign through your `TransactionSigner`, submit and poll. |

`RpcRegistry` takes `rpcUrl` (or a `server` object), the network passphrase and the registry contract ID. It checks that the RPC endpoint serves the expected network before it answers.

## Signing

Implement `TransactionSigner`:

```ts
const signer: TransactionSigner = {
  publicKey: 'G...', // the grant owner
  async signTransaction(xdr, { networkPassphrase }) {
    /* return the signed transaction XDR */
  },
};
```

The signer must be the grant owner (source-account authorization). The client rejects a signed transaction whose hash differs from the one it prepared.

## Delivery

Implement `EnvelopeTransport.send(serialized, descriptor)` for your private channel. Pass it to `deliverDisclosure`, which checks the grant immediately before each send. Check again before each retrieval if your service lets auditors pull envelopes.

## Adapters

Implement `ConfidentialTokenAdapter.checkRecord(record, { network })` and return `verified`, `unsupported` or `mismatch`. Return `verified` only for evidence you obtained independently of the holder. A `mismatch` aborts the open.

## Configuration

| Input                | Source                                                |
| -------------------- | ----------------------------------------------------- |
| RPC URL              | Your configuration. Not built into the library        |
| Network passphrase   | Must equal the registry deployment's                  |
| Registry contract ID | `C...` from your deployment                           |
| Signing key          | Your key store. Never an argument or a committed file |
