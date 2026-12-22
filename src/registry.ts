/** Clients for the keyhole-contract grant registry. */
import {
  Account,
  Address,
  BASE_FEE,
  Contract,
  StrKey,
  TransactionBuilder,
  nativeToScVal,
  rpc,
  scValToNative,
  xdr,
} from '@stellar/stellar-sdk';
import { fromHex, toHex } from './encoding.js';
import { KeyholeError } from './errors.js';
import { address, hex32, integer, contractId as parseContractId } from './validate.js';

export type GrantStatus = 'Active' | 'Expired' | 'Revoked';

/** A grant as the registry reports it. Everything here is public ledger data. */
export interface GrantRecord {
  owner: string;
  /** 32 bytes, hex. */
  commitment: string;
  /** Unix time in seconds. */
  expiresAt: number;
  revoked: boolean;
  status: GrantStatus;
}

export interface RegistryReader {
  /** Network passphrase this registry lives on. */
  readonly network: string;
  readonly contractId: string;
  /** Throws `GRANT_NOT_FOUND` or `REGISTRY_UNAVAILABLE`. */
  getGrant(grantId: string): Promise<GrantRecord>;
}

export interface GrantRegistration {
  owner: string;
  grantId: string;
  commitment: string;
  expiresAt: number;
}

export interface RegistryWriter {
  grant(registration: GrantRegistration): Promise<void>;
  revoke(owner: string, grantId: string): Promise<void>;
}

/** Error codes of keyhole-contract. */
export const CONTRACT_ERRORS: Readonly<Record<number, string>> = {
  1: 'DuplicateId',
  2: 'InvalidCommitment',
  3: 'ExpiryInPast',
  4: 'LifetimeTooLong',
  5: 'NotFound',
  6: 'NotOwner',
  7: 'InvalidConfig',
};

const NOT_FOUND = 5;
const ZERO_COMMITMENT = '0'.repeat(64);

/** Reject values that would otherwise fail as raw errors, or be stored, further down. */
function parseRegistration(input: GrantRegistration): GrantRegistration {
  return {
    owner: address(input.owner, 'owner'),
    grantId: hex32(input.grantId, 'grantId'),
    commitment: hex32(input.commitment, 'commitment'),
    expiresAt: integer(input.expiresAt, 'expiresAt', 0, Number.MAX_SAFE_INTEGER),
  };
}

function rejected(code: number): KeyholeError {
  return new KeyholeError(
    'REGISTRY_REJECTED',
    `registry rejected the call: ${CONTRACT_ERRORS[code] ?? `error ${code}`}`,
  );
}

/**
 * In-memory stand-in that follows the contract's rules, for tests and local demos.
 * It performs no authorization: the `owner` argument is trusted. Never use it as
 * evidence of anything.
 */
export class MemoryRegistry implements RegistryReader, RegistryWriter {
  readonly network: string;
  readonly contractId: string;
  private readonly grants = new Map<string, Omit<GrantRecord, 'status'>>();
  private readonly now: () => number;
  private readonly maxLifetime: number;

  constructor(options: {
    network: string;
    contractId: string;
    now?: () => number;
    maxLifetimeSeconds?: number;
  }) {
    this.network = options.network;
    this.contractId = options.contractId;
    this.now = options.now ?? (() => Math.floor(Date.now() / 1000));
    this.maxLifetime = options.maxLifetimeSeconds ?? 365 * 24 * 3600;
  }

  async grant(registration: GrantRegistration): Promise<void> {
    const { owner, grantId, commitment, expiresAt } = parseRegistration(registration);
    if (commitment === ZERO_COMMITMENT) throw rejected(2);
    if (expiresAt <= this.now()) throw rejected(3);
    if (expiresAt - this.now() > this.maxLifetime) throw rejected(4);
    if (this.grants.has(grantId)) throw rejected(1);
    this.grants.set(grantId, { owner, commitment, expiresAt, revoked: false });
  }

  async revoke(owner: string, grantId: string): Promise<void> {
    const stored = this.grants.get(grantId);
    if (stored === undefined) throw rejected(NOT_FOUND);
    if (stored.owner !== owner) throw rejected(6);
    stored.revoked = true;
  }

  async getGrant(grantId: string): Promise<GrantRecord> {
    const stored = this.grants.get(grantId);
    if (stored === undefined) {
      throw new KeyholeError('GRANT_NOT_FOUND', 'no grant with this ID');
    }
    const status = stored.revoked
      ? 'Revoked'
      : this.now() >= stored.expiresAt
        ? 'Expired'
        : 'Active';
    return { ...stored, status };
  }
}

/** The RPC methods the client uses; `rpc.Server` satisfies it. */
export type RegistryRpc = Pick<
  rpc.Server,
  'getNetwork' | 'getAccount' | 'simulateTransaction' | 'sendTransaction' | 'getTransaction'
>;

/** Signs for the owner, for example a wallet or a `Keypair` held by the integrator. */
export interface TransactionSigner {
  /** G... address. It is the transaction source and must equal the grant owner. */
  publicKey: string;
  signTransaction(transactionXdr: string, options: { networkPassphrase: string }): Promise<string>;
}

export interface RpcRegistryOptions {
  network: string;
  contractId: string;
  /** Stellar RPC endpoint. Ignored when `server` is given. */
  rpcUrl?: string;
  server?: RegistryRpc;
  /** Needed only for `grant` and `revoke`. */
  signer?: TransactionSigner;
  /** Delay between confirmation polls. */
  pollIntervalMs?: number;
  /** Number of confirmation polls before giving up. */
  pollAttempts?: number;
}

/** Source for read-only simulations; it never signs or pays. */
const READ_SOURCE = StrKey.encodeEd25519PublicKey(Buffer.alloc(32));
const TIMEOUT_SECONDS = 60;

function contractError(message: string): number | undefined {
  const match = /Error\(Contract, #(\d+)\)/.exec(message);
  return match ? Number(match[1]) : undefined;
}

/** Decode the `GrantView` returned by the contract's `get`. */
export function decodeGrantView(value: xdr.ScVal): GrantRecord {
  try {
    const view = scValToNative(value) as Record<string, unknown>;
    const status = (view.status as unknown[])[0];
    const commitment = view.commitment;
    if (status !== 'Active' && status !== 'Expired' && status !== 'Revoked') {
      throw new Error('unknown status');
    }
    if (!(commitment instanceof Uint8Array) || commitment.length !== 32) {
      throw new Error('bad commitment');
    }
    if (typeof view.revoked !== 'boolean') throw new Error('bad revoked flag');
    return {
      owner: address(view.owner, 'owner'),
      commitment: toHex(commitment),
      expiresAt: integer(Number(view.expires_at), 'expires_at', 0, Number.MAX_SAFE_INTEGER),
      revoked: view.revoked,
      status,
    };
  } catch (cause) {
    throw new KeyholeError('REGISTRY_UNAVAILABLE', 'registry returned an unexpected value', {
      cause,
    });
  }
}

function bytes32(hex: string): xdr.ScVal {
  return nativeToScVal(Buffer.from(fromHex(hex32(hex, 'value'))), { type: 'bytes' });
}

/** Registry client over Stellar RPC. */
export class RpcRegistry implements RegistryReader, RegistryWriter {
  readonly network: string;
  readonly contractId: string;
  private readonly server: RegistryRpc;
  private readonly options: RpcRegistryOptions;
  private networkChecked = false;

  constructor(options: RpcRegistryOptions) {
    this.network = options.network;
    this.contractId = parseContractId(options.contractId, 'contractId');
    this.options = options;
    if (options.server !== undefined) {
      this.server = options.server;
    } else if (options.rpcUrl !== undefined) {
      this.server = new rpc.Server(options.rpcUrl, {
        allowHttp: /^http:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/.test(options.rpcUrl),
      });
    } else {
      throw new KeyholeError('MALFORMED', 'RpcRegistry needs rpcUrl or server');
    }
  }

  async getGrant(grantId: string): Promise<GrantRecord> {
    const operation = new Contract(this.contractId).call('get', bytes32(grantId));
    const simulation = await this.reach(async () => {
      await this.checkNetwork();
      return this.server.simulateTransaction(this.build(new Account(READ_SOURCE, '0'), operation));
    });
    if (rpc.Api.isSimulationError(simulation)) {
      if (contractError(simulation.error) === NOT_FOUND) {
        throw new KeyholeError('GRANT_NOT_FOUND', 'no grant with this ID');
      }
      throw new KeyholeError('REGISTRY_UNAVAILABLE', 'registry simulation failed');
    }
    if (simulation.result === undefined) {
      throw new KeyholeError('REGISTRY_UNAVAILABLE', 'registry simulation returned no value');
    }
    return decodeGrantView(simulation.result.retval);
  }

  async grant(registration: GrantRegistration): Promise<void> {
    const { owner, grantId, commitment, expiresAt } = parseRegistration(registration);
    await this.submit(
      owner,
      new Contract(this.contractId).call(
        'grant',
        new Address(owner).toScVal(),
        bytes32(grantId),
        bytes32(commitment),
        nativeToScVal(BigInt(expiresAt), { type: 'u64' }),
      ),
    );
  }

  async revoke(owner: string, grantId: string): Promise<void> {
    const holder = address(owner, 'owner');
    await this.submit(
      holder,
      new Contract(this.contractId).call('revoke', new Address(holder).toScVal(), bytes32(grantId)),
    );
  }

  private build(source: Account, operation: xdr.Operation) {
    return new TransactionBuilder(source, { fee: BASE_FEE, networkPassphrase: this.network })
      .addOperation(operation)
      .setTimeout(TIMEOUT_SECONDS)
      .build();
  }

  private async reach<T>(call: () => Promise<T>): Promise<T> {
    try {
      return await call();
    } catch (cause) {
      if (cause instanceof KeyholeError) throw cause;
      throw new KeyholeError('REGISTRY_UNAVAILABLE', 'could not reach the registry', { cause });
    }
  }

  /** An RPC endpoint for another network must not vouch for a grant. */
  private async checkNetwork(): Promise<void> {
    if (this.networkChecked) return;
    const { passphrase } = await this.server.getNetwork();
    if (passphrase !== this.network) {
      throw new KeyholeError('UNVERIFIABLE', 'RPC endpoint serves a different network');
    }
    this.networkChecked = true;
  }

  private async submit(owner: string, operation: xdr.Operation): Promise<void> {
    const { signer } = this.options;
    if (signer === undefined) throw new KeyholeError('SUBMIT_FAILED', 'no signer configured');
    // Only source-account authorization is supported so far.
    if (signer.publicKey !== owner) {
      throw new KeyholeError('SUBMIT_FAILED', 'signer must be the grant owner');
    }
    const prepared = await this.reach(async () => {
      await this.checkNetwork();
      const tx = this.build(await this.server.getAccount(owner), operation);
      const simulation = await this.server.simulateTransaction(tx);
      if (rpc.Api.isSimulationError(simulation)) {
        const code = contractError(simulation.error);
        if (code !== undefined) throw rejected(code);
        throw new KeyholeError('SUBMIT_FAILED', 'transaction simulation failed');
      }
      return rpc.assembleTransaction(tx, simulation).build();
    });

    const signedXdr = await signer.signTransaction(prepared.toXDR(), {
      networkPassphrase: this.network,
    });
    let signed: ReturnType<typeof TransactionBuilder.fromXDR>;
    try {
      signed = TransactionBuilder.fromXDR(signedXdr, this.network);
    } catch (cause) {
      throw new KeyholeError('SUBMIT_FAILED', 'signer returned an invalid transaction', { cause });
    }
    if (toHex(signed.hash()) !== toHex(prepared.hash())) {
      throw new KeyholeError('SUBMIT_FAILED', 'signer returned a different transaction');
    }

    const sent = await this.reach(() => this.server.sendTransaction(signed));
    if (sent.status !== 'PENDING' && sent.status !== 'DUPLICATE') {
      throw new KeyholeError('SUBMIT_FAILED', `transaction not accepted: ${sent.status}`);
    }
    const attempts = this.options.pollAttempts ?? 30;
    for (let attempt = 0; attempt < attempts; attempt += 1) {
      // The transaction is already submitted, so a failed poll says nothing about it: keep polling.
      const result = await this.server.getTransaction(sent.hash).catch(() => undefined);
      if (result?.status === rpc.Api.GetTransactionStatus.SUCCESS) return;
      if (result?.status === rpc.Api.GetTransactionStatus.FAILED) {
        throw new KeyholeError('SUBMIT_FAILED', `transaction ${sent.hash} failed`);
      }
      await new Promise((resolve) => setTimeout(resolve, this.options.pollIntervalMs ?? 1000));
    }
    throw new KeyholeError('SUBMIT_FAILED', `transaction ${sent.hash} was not confirmed in time`);
  }
}
