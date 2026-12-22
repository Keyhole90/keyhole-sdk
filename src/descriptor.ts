/** Grant descriptors, their canonical encoding and the on-chain commitment. */
import { fromHex, lengthPrefixed, randomHex32, sha256, text, toHex, u32, u64 } from './encoding.js';
import { address, contractId, hex32, integer, malformed, object, string } from './validate.js';

export const DESCRIPTOR_VERSION = 1;
/** Largest inclusive ledger range one grant can cover (about 7 days at 5 s per ledger). */
export const MAX_LEDGER_RANGE = 120_960;
/** Largest number of records one bundle can carry. */
export const MAX_RECORDS = 100;

const DESCRIPTOR_DOMAIN = 'keyhole/descriptor/v1';
const COMMITMENT_DOMAIN = 'keyhole/commitment/v1';
const U32_MAX = 0xffff_ffff;

/** Explicit, inclusive ledger-bounded record selection. */
export interface LedgerRangeScope {
  kind: 'ledger-range';
  fromLedger: number;
  toLedger: number;
  maxRecords: number;
}

/** Private description of one grant. Only its commitment goes on chain. */
export interface GrantDescriptor {
  version: 1;
  /** Network passphrase of the deployment. */
  network: string;
  /** Registry contract ID (C...). */
  registry: string;
  /** 32 random bytes, hex. Public on chain. */
  grantId: string;
  /** Holder address (G... or C...). */
  owner: string;
  /** Auditor X25519 public key, hex. */
  auditor: string;
  /** Token contract ID (C...). */
  token: string;
  scope: LedgerRangeScope;
  /** Unix time in seconds; the grant is expired from this instant on. */
  expiresAt: number;
  /** 32 random bytes, hex. Prevents guessing the private fields from the commitment. */
  salt: string;
}

export interface PrepareGrantInput {
  network: string;
  registry: string;
  owner: string;
  auditor: string;
  token: string;
  scope: { fromLedger: number; toLedger: number; maxRecords?: number };
  expiresAt: number;
}

/** Build a validated descriptor with a fresh random grant ID and salt. */
export function prepareGrant(input: PrepareGrantInput): GrantDescriptor {
  return parseDescriptor({
    version: DESCRIPTOR_VERSION,
    network: input.network,
    registry: input.registry,
    grantId: randomHex32(),
    owner: input.owner,
    auditor: input.auditor,
    token: input.token,
    scope: {
      kind: 'ledger-range',
      fromLedger: input.scope.fromLedger,
      toLedger: input.scope.toLedger,
      maxRecords: input.scope.maxRecords ?? MAX_RECORDS,
    },
    expiresAt: input.expiresAt,
    salt: randomHex32(),
  });
}

/** Validate untrusted input as a descriptor. Unknown fields are rejected. */
export function parseDescriptor(value: unknown): GrantDescriptor {
  const d = object(value, 'descriptor', [
    'version',
    'network',
    'registry',
    'grantId',
    'owner',
    'auditor',
    'token',
    'scope',
    'expiresAt',
    'salt',
  ]);
  if (d.version !== DESCRIPTOR_VERSION) malformed('unsupported descriptor version');
  const scope = object(d.scope, 'scope', ['kind', 'fromLedger', 'toLedger', 'maxRecords']);
  if (scope.kind !== 'ledger-range') malformed('unsupported scope kind');
  const fromLedger = integer(scope.fromLedger, 'scope.fromLedger', 1, U32_MAX);
  const toLedger = integer(scope.toLedger, 'scope.toLedger', fromLedger, U32_MAX);
  if (toLedger - fromLedger + 1 > MAX_LEDGER_RANGE) {
    malformed(`scope covers more than ${MAX_LEDGER_RANGE} ledgers`);
  }
  return {
    version: DESCRIPTOR_VERSION,
    network: string(d.network, 'network', 128),
    registry: contractId(d.registry, 'registry'),
    grantId: hex32(d.grantId, 'grantId'),
    owner: address(d.owner, 'owner'),
    auditor: hex32(d.auditor, 'auditor'),
    token: contractId(d.token, 'token'),
    scope: {
      kind: 'ledger-range',
      fromLedger,
      toLedger,
      maxRecords: integer(scope.maxRecords, 'scope.maxRecords', 1, MAX_RECORDS),
    },
    expiresAt: integer(d.expiresAt, 'expiresAt', 1, Number.MAX_SAFE_INTEGER),
    salt: hex32(d.salt, 'salt'),
  };
}

/**
 * Canonical bytes of a descriptor: a fixed field order, each field prefixed by
 * its u32 big-endian length. Independent of JSON key order and whitespace.
 */
export function encodeDescriptor(descriptor: GrantDescriptor): Uint8Array {
  const d = parseDescriptor(descriptor);
  return lengthPrefixed(
    text(DESCRIPTOR_DOMAIN),
    u32(d.version),
    text(d.network),
    text(d.registry),
    fromHex(d.grantId),
    text(d.owner),
    fromHex(d.auditor),
    text(d.token),
    text(d.scope.kind),
    u32(d.scope.fromLedger),
    u32(d.scope.toLedger),
    u32(d.scope.maxRecords),
    u64(d.expiresAt),
    fromHex(d.salt),
  );
}

/** The 32-byte value stored on chain: binds the descriptor and the ciphertext digest. */
export function computeCommitment(
  descriptor: GrantDescriptor,
  ciphertextDigest: Uint8Array,
): string {
  if (ciphertextDigest.length !== 32) malformed('ciphertext digest must be 32 bytes');
  return toHex(
    sha256(lengthPrefixed(text(COMMITMENT_DOMAIN), encodeDescriptor(descriptor), ciphertextDigest)),
  );
}
