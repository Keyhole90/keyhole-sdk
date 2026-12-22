import { StrKey } from '@stellar/stellar-sdk';
import {
  MemoryRegistry,
  SyntheticTokenAdapter,
  generateAuditorKeyPair,
  prepareGrant,
  sealDisclosure,
  syntheticRecordCommitment,
  type DisclosureRecord,
} from '../src/index.js';

export const NETWORK = 'Test SDF Network ; September 2015';
export const REGISTRY = StrKey.encodeContract(Buffer.alloc(32, 1));
export const TOKEN = StrKey.encodeContract(Buffer.alloc(32, 2));
export const OTHER_CONTRACT = StrKey.encodeContract(Buffer.alloc(32, 3));
export const OWNER = StrKey.encodeEd25519PublicKey(Buffer.alloc(32, 4));
export const PEER = StrKey.encodeEd25519PublicKey(Buffer.alloc(32, 5));
export const T0 = 1_800_000_000;

export function record(overrides: Partial<DisclosureRecord> = {}): DisclosureRecord {
  return {
    id: 'synthetic-1',
    token: TOKEN,
    ledger: 1_500,
    from: OWNER,
    to: PEER,
    amount: '1000',
    opening: 'ab'.repeat(32),
    ...overrides,
  };
}

/** A registered grant over two synthetic records; only the first is adapter-verifiable. */
export async function setup() {
  const clock = { now: T0 };
  const now = () => clock.now;
  const registry = new MemoryRegistry({ network: NETWORK, contractId: REGISTRY, now });
  const auditorKey = await generateAuditorKeyPair();
  const second: DisclosureRecord = {
    id: 'synthetic-2',
    token: TOKEN,
    ledger: 1_600,
    from: PEER,
    to: OWNER,
    amount: '7',
  };
  const records = [record(), second];
  const adapter = new SyntheticTokenAdapter(
    TOKEN,
    new Map([['synthetic-1', syntheticRecordCommitment(record(), NETWORK)]]),
  );
  const descriptor = prepareGrant({
    network: NETWORK,
    registry: REGISTRY,
    owner: OWNER,
    auditor: auditorKey.publicKey,
    token: TOKEN,
    scope: { fromLedger: 1_000, toLedger: 2_000 },
    expiresAt: T0 + 3_600,
  });
  const { envelope, commitment } = await sealDisclosure(descriptor, records);
  await registry.grant({
    owner: OWNER,
    grantId: descriptor.grantId,
    commitment,
    expiresAt: descriptor.expiresAt,
  });
  const options = { registry, auditorKey, adapter, now, expect: { owner: OWNER, token: TOKEN } };
  return { clock, registry, auditorKey, records, descriptor, envelope, commitment, options };
}
