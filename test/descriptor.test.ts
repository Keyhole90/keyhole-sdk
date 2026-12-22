import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  MAX_LEDGER_RANGE,
  computeCommitment,
  encodeDescriptor,
  parseDescriptor,
  type GrantDescriptor,
} from '../src/index.js';
import { OTHER_CONTRACT, PEER } from './helpers.js';

interface Vectors {
  descriptor: GrantDescriptor;
  ciphertextDigest: string;
  encodedDescriptor: string;
  commitment: string;
}

const vectors = JSON.parse(
  readFileSync(new URL('./fixtures/vectors.json', import.meta.url), 'utf8'),
) as Vectors;
const digest = Buffer.from(vectors.ciphertextDigest, 'hex');
const base = vectors.descriptor;

describe('canonical encoding', () => {
  it('matches the published vector', () => {
    expect(Buffer.from(encodeDescriptor(base)).toString('hex')).toBe(vectors.encodedDescriptor);
    expect(computeCommitment(base, digest)).toBe(vectors.commitment);
  });

  it('ignores JSON key order', () => {
    const reversed: unknown = Object.fromEntries(Object.entries(base).reverse());
    expect(computeCommitment(parseDescriptor(reversed), digest)).toBe(vectors.commitment);
  });

  it.each<[string, Partial<GrantDescriptor>]>([
    ['network', { network: 'Standalone Network ; February 2017' }],
    ['registry', { registry: OTHER_CONTRACT }],
    ['grantId', { grantId: '00'.repeat(32) }],
    ['owner', { owner: PEER }],
    ['auditor', { auditor: '00'.repeat(32) }],
    ['token', { token: OTHER_CONTRACT }],
    ['fromLedger', { scope: { ...base.scope, fromLedger: base.scope.fromLedger + 1 } }],
    ['toLedger', { scope: { ...base.scope, toLedger: base.scope.toLedger + 1 } }],
    ['maxRecords', { scope: { ...base.scope, maxRecords: base.scope.maxRecords - 1 } }],
    ['expiresAt', { expiresAt: base.expiresAt + 1 }],
    ['salt', { salt: '00'.repeat(32) }],
  ])('commitment changes with %s', (_field, change) => {
    expect(computeCommitment({ ...base, ...change }, digest)).not.toBe(vectors.commitment);
  });

  it('commitment changes with the ciphertext digest', () => {
    expect(computeCommitment(base, new Uint8Array(32))).not.toBe(vectors.commitment);
  });

  it('rejects an unsupported version and an oversized range', () => {
    expect(() => parseDescriptor({ ...base, version: 2 })).toThrow(/version/);
    const scope = { ...base.scope, toLedger: base.scope.fromLedger + MAX_LEDGER_RANGE };
    expect(() => parseDescriptor({ ...base, scope })).toThrow(/ledgers/);
  });
});
