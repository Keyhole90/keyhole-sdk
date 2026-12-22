# Setup and environment

Node 22 or later (CI uses Node 24).

```sh
npm ci
npm run typecheck
npm run lint
npm run format:check
npm test
npm run build
npm run demo
```

`npm run demo` needs no network and writes nothing to disk.

## Environment variables

Names only are in `.env.example`.

| Variable                     | Used by                          | Meaning                                                         |
| ---------------------------- | -------------------------------- | --------------------------------------------------------------- |
| `STELLAR_RPC_URL`            | `RpcRegistry`, `npm run testnet` | RPC endpoint                                                    |
| `STELLAR_NETWORK_PASSPHRASE` | same                             | Defaults to the public testnet passphrase in the testnet script |
| `KEYHOLE_REGISTRY_ID`        | `npm run testnet`                | Deployed `keyhole-contract` ID                                  |
| `FRIENDBOT_URL`              | `npm run testnet`                | Defaults to the public testnet Friendbot                        |

## Testnet script

Deploy `keyhole-contract` to testnet (see its docs), then:

```sh
KEYHOLE_REGISTRY_ID=C... STELLAR_RPC_URL=<testnet RPC URL> npm run testnet
```

The script generates a throwaway holder key, funds it through Friendbot, registers a grant, delivers and opens it as the auditor, revokes it and checks that the report changes from `active` to `revoked`. The key is never written to disk. It refuses to run on any network but testnet.

## Test vectors

`npm run gen:vectors` rewrites `test/fixtures/vectors.json` from synthetic values.
