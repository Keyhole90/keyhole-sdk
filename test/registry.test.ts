import {
  Account,
  Keypair,
  SorobanDataBuilder,
  TransactionBuilder,
  nativeToScVal,
  xdr,
} from '@stellar/stellar-sdk';
import { describe, expect, it, vi } from 'vitest';
import {
  KeyholeError,
  MemoryRegistry,
  RpcRegistry,
  type RegistryRpc,
  type TransactionSigner,
} from '../src/index.js';
import { NETWORK, OWNER, PEER, REGISTRY, T0 } from './helpers.js';

const ID = '07'.repeat(32);
const COMMITMENT = '09'.repeat(32);

/** The ScVal shape the contract's `get` returns: a symbol-keyed map. */
function view(status: string): xdr.ScVal {
  const entry = (key: string, val: xdr.ScVal) =>
    new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol(key), val });
  return xdr.ScVal.scvMap([
    entry('commitment', xdr.ScVal.scvBytes(Buffer.from(COMMITMENT, 'hex'))),
    entry('expires_at', nativeToScVal(BigInt(T0), { type: 'u64' })),
    entry('owner', nativeToScVal(OWNER, { type: 'address' })),
    entry('revoked', xdr.ScVal.scvBool(status === 'Revoked')),
    entry('status', xdr.ScVal.scvVec([xdr.ScVal.scvSymbol(status)])),
  ]);
}

function server(simulation: object, passphrase = NETWORK): RegistryRpc {
  return {
    getNetwork: async () => ({ passphrase }),
    simulateTransaction: async () => simulation,
  } as unknown as RegistryRpc;
}

const success = (retval: xdr.ScVal) => ({
  _parsed: true,
  transactionData: new SorobanDataBuilder(),
  minResourceFee: '100',
  result: { auth: [], retval },
  latestLedger: 1,
});

const client = (rpcServer: RegistryRpc, signer?: TransactionSigner) =>
  new RpcRegistry({
    network: NETWORK,
    contractId: REGISTRY,
    server: rpcServer,
    signer,
    pollIntervalMs: 0,
    pollAttempts: 2,
  });

const code = (expected: string) => (error: unknown) =>
  error instanceof KeyholeError && error.code === expected;

describe('RpcRegistry reads', () => {
  it.each(['Active', 'Expired', 'Revoked'])('decodes a %s grant', async (status) => {
    await expect(client(server(success(view(status)))).getGrant(ID)).resolves.toEqual({
      owner: OWNER,
      commitment: COMMITMENT,
      expiresAt: T0,
      revoked: status === 'Revoked',
      status,
    });
  });

  it('maps contract NotFound', async () => {
    const rpcServer = server({ error: 'HostError: Error(Contract, #5)', latestLedger: 1 });
    await expect(client(rpcServer).getGrant(ID)).rejects.toSatisfy(code('GRANT_NOT_FOUND'));
  });

  it('treats other failures as unavailable', async () => {
    const broken = server({ error: 'HostError: Error(Storage, #1)', latestLedger: 1 });
    await expect(client(broken).getGrant(ID)).rejects.toSatisfy(code('REGISTRY_UNAVAILABLE'));
    const offline = {
      getNetwork: async () => {
        throw new Error('ECONNREFUSED');
      },
    } as unknown as RegistryRpc;
    await expect(client(offline).getGrant(ID)).rejects.toSatisfy(code('REGISTRY_UNAVAILABLE'));
    const odd = server(success(xdr.ScVal.scvVoid()));
    await expect(client(odd).getGrant(ID)).rejects.toSatisfy(code('REGISTRY_UNAVAILABLE'));
  });

  it('refuses an endpoint for another network', async () => {
    const rpcServer = server(success(view('Active')), 'Some Other Network');
    await expect(client(rpcServer).getGrant(ID)).rejects.toSatisfy(code('UNVERIFIABLE'));
  });
});

describe('RpcRegistry writes', () => {
  // A throwaway key generated per run; it holds nothing.
  const keypair = Keypair.random();
  const owner = keypair.publicKey();
  const signer: TransactionSigner = {
    publicKey: owner,
    signTransaction: async (envelope, { networkPassphrase }) => {
      const tx = TransactionBuilder.fromXDR(envelope, networkPassphrase);
      tx.sign(keypair);
      return tx.toXDR();
    },
  };
  const writable = (status: string) => {
    const sendTransaction = vi.fn(async () => ({ status: 'PENDING', hash: 'aa' }));
    const rpcServer = {
      ...server(success(xdr.ScVal.scvVoid())),
      getAccount: async () => new Account(owner, '1'),
      sendTransaction,
      getTransaction: async () => ({ status }),
    } as unknown as RegistryRpc;
    return { rpcServer, sendTransaction };
  };
  const registration = { owner, grantId: ID, commitment: COMMITMENT, expiresAt: T0 };

  it('simulates, signs, sends and confirms', async () => {
    const { rpcServer, sendTransaction } = writable('SUCCESS');
    await client(rpcServer, signer).grant(registration);
    await client(rpcServer, signer).revoke(owner, ID);
    expect(sendTransaction).toHaveBeenCalledTimes(2);
  });

  it.each(['FAILED', 'NOT_FOUND'])('reports a %s transaction', async (status) => {
    const { rpcServer } = writable(status);
    await expect(client(rpcServer, signer).grant(registration)).rejects.toSatisfy(
      code('SUBMIT_FAILED'),
    );
  });

  it('keeps polling when a confirmation poll fails', async () => {
    const { rpcServer } = writable('SUCCESS');
    const getTransaction = vi
      .fn()
      .mockRejectedValueOnce(new Error('ECONNRESET'))
      .mockResolvedValue({ status: 'SUCCESS' });
    const flaky = { ...rpcServer, getTransaction } as unknown as RegistryRpc;
    await expect(client(flaky, signer).grant(registration)).resolves.toBeUndefined();
    expect(getTransaction).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['owner', { owner: 'nobody' }],
    ['expiry', { expiresAt: 1.5 }],
    ['grant ID', { grantId: 'zz' }],
  ])('rejects a malformed %s before contacting the network', async (_name, bad) => {
    const { rpcServer, sendTransaction } = writable('SUCCESS');
    await expect(client(rpcServer, signer).grant({ ...registration, ...bad })).rejects.toSatisfy(
      code('MALFORMED'),
    );
    expect(sendTransaction).not.toHaveBeenCalled();
  });

  it('reports a signer that returns garbage', async () => {
    const { rpcServer } = writable('SUCCESS');
    const garbage: TransactionSigner = { publicKey: owner, signTransaction: async () => 'nope' };
    await expect(client(rpcServer, garbage).revoke(owner, ID)).rejects.toSatisfy(
      code('SUBMIT_FAILED'),
    );
  });

  it('rejects a signer that swaps the transaction', async () => {
    const { rpcServer, sendTransaction } = writable('SUCCESS');
    let first: string | undefined;
    const swapping: TransactionSigner = {
      publicKey: owner,
      signTransaction: async (envelope, options) => {
        first ??= await signer.signTransaction(envelope, options);
        return first;
      },
    };
    const registry = client(rpcServer, swapping);
    await registry.grant(registration);
    await expect(registry.revoke(owner, ID)).rejects.toSatisfy(code('SUBMIT_FAILED'));
    expect(sendTransaction).toHaveBeenCalledTimes(1);
  });

  it('needs the owner as signer', async () => {
    const { rpcServer } = writable('SUCCESS');
    await expect(client(rpcServer, signer).revoke(PEER, ID)).rejects.toSatisfy(
      code('SUBMIT_FAILED'),
    );
    await expect(client(rpcServer).revoke(owner, ID)).rejects.toSatisfy(code('SUBMIT_FAILED'));
  });
});

describe('MemoryRegistry follows the contract rules', () => {
  it('rejects what the contract rejects', async () => {
    const registry = new MemoryRegistry({
      network: NETWORK,
      contractId: REGISTRY,
      now: () => T0,
    });
    const base = { owner: OWNER, grantId: ID, commitment: COMMITMENT, expiresAt: T0 + 10 };
    for (const bad of [
      { commitment: '00'.repeat(32) },
      { expiresAt: T0 },
      { expiresAt: T0 + 366 * 24 * 3600 },
    ]) {
      await expect(registry.grant({ ...base, ...bad })).rejects.toSatisfy(
        code('REGISTRY_REJECTED'),
      );
    }
    await expect(registry.grant({ ...base, expiresAt: Number.NaN })).rejects.toSatisfy(
      code('MALFORMED'),
    );
    await registry.grant(base);
    await expect(registry.grant(base)).rejects.toThrow(/DuplicateId/);
    await expect(registry.revoke(PEER, ID)).rejects.toThrow(/NotOwner/);
    await registry.revoke(OWNER, ID);
    await registry.revoke(OWNER, ID);
    expect((await registry.getGrant(ID)).status).toBe('Revoked');
  });
});
