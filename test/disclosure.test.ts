import { describe, expect, it, vi } from 'vitest';
import {
  KeyholeError,
  MemoryRegistry,
  auditDisclosure,
  deliverDisclosure,
  envelopeCommitment,
  generateAuditorKeyPair,
  openDisclosure,
  parseEnvelope,
  sealDisclosure,
  serializeEnvelope,
  verifyGrant,
  type DisclosureEnvelope,
  type GrantRecord,
  type KeyholeErrorCode,
  type RegistryReader,
} from '../src/index.js';
import {
  NETWORK,
  OTHER_CONTRACT,
  OWNER,
  PEER,
  REGISTRY,
  T0,
  TOKEN,
  record,
  setup,
} from './helpers.js';

async function failsWith(promise: Promise<unknown>, code: KeyholeErrorCode) {
  await expect(promise).rejects.toSatisfy(
    (error) => error instanceof KeyholeError && error.code === code,
  );
}

/** Flip one bit of a base64 field. */
function tamper(value: string): string {
  const bytes = Buffer.from(value, 'base64');
  bytes[0] = bytes[0]! ^ 1;
  return bytes.toString('base64');
}

describe('holder to auditor', () => {
  it('opens an active grant and labels provenance', async () => {
    const { envelope, records, options } = await setup();
    const opened = await openDisclosure(serializeEnvelope(envelope), options);
    expect(opened.records.map((r) => r.record)).toEqual(records);
    expect(opened.records.map((r) => r.provenance)).toEqual([
      'adapter-verified',
      'holder-supplied',
    ]);
    expect(opened.completeness).toBe('not-attested');
  });

  it('labels everything holder-supplied without an adapter', async () => {
    const { envelope, options } = await setup();
    const opened = await openDisclosure(envelope, { ...options, adapter: undefined });
    expect(opened.records.every((r) => r.provenance === 'holder-supplied')).toBe(true);
  });

  it('does not put record contents in the clear', async () => {
    const { envelope } = await setup();
    expect(serializeEnvelope(envelope)).not.toContain('synthetic-1');
    expect(serializeEnvelope(envelope)).not.toContain(PEER);
  });

  it('rejects a record that contradicts the adapter evidence', async () => {
    const { registry, descriptor, options } = await setup();
    const next = { ...descriptor, grantId: '22'.repeat(32) };
    const sealed = await sealDisclosure(next, [record({ amount: '1' })]);
    await registry.grant({ ...next, commitment: sealed.commitment });
    await failsWith(openDisclosure(sealed.envelope, options), 'UNVERIFIABLE');
  });
});

describe('sealing', () => {
  it('uses a fresh encapsulated key every time', async () => {
    const { descriptor, records } = await setup();
    const first = await sealDisclosure(descriptor, records);
    const second = await sealDisclosure(descriptor, records);
    expect(first.envelope.enc).not.toBe(second.envelope.enc);
    expect(first.envelope.ciphertext).not.toBe(second.envelope.ciphertext);
    expect(first.commitment).not.toBe(second.commitment);
  });

  it.each([
    ['zero', '00'.repeat(32)],
    ['order-1', `01${'00'.repeat(31)}`],
  ])('refuses the low-order auditor key: %s', async (_name, auditor) => {
    const { descriptor, records } = await setup();
    await failsWith(sealDisclosure({ ...descriptor, auditor }, records), 'MALFORMED');
  });
});

describe('scope', () => {
  it.each([
    ['below the range', { ledger: 999 }],
    ['above the range', { ledger: 2_001 }],
    ['of another token', { token: OTHER_CONTRACT }],
    ['of another party', { from: PEER, to: PEER }],
  ])('refuses to seal a record %s', async (_name, overrides) => {
    const { descriptor } = await setup();
    await failsWith(sealDisclosure(descriptor, [record(overrides)]), 'OUT_OF_SCOPE');
  });

  it('accepts both range boundaries', async () => {
    const { descriptor } = await setup();
    const edges = [record({ ledger: 1_000 }), record({ id: 'b', ledger: 2_000 })];
    await expect(sealDisclosure(descriptor, edges)).resolves.toBeDefined();
  });

  it('enforces the record limit and rejects duplicates', async () => {
    const { descriptor } = await setup();
    const limited = { ...descriptor, scope: { ...descriptor.scope, maxRecords: 1 } };
    await failsWith(sealDisclosure(limited, [record(), record({ id: 'b' })]), 'TOO_LARGE');
    await failsWith(sealDisclosure(descriptor, [record(), record()]), 'MALFORMED');
  });
});

describe('blocked states', () => {
  it('wrong auditor key', async () => {
    const { envelope, options } = await setup();
    const other = await generateAuditorKeyPair();
    await failsWith(openDisclosure(envelope, { ...options, auditorKey: other }), 'WRONG_AUDITOR');
    // Claiming the right public key does not help without the private key.
    const forged = { publicKey: options.auditorKey.publicKey, privateKey: other.privateKey };
    await failsWith(openDisclosure(envelope, { ...options, auditorKey: forged }), 'DECRYPT_FAILED');
  });

  it.each([
    ['network', 'Standalone Network ; February 2017', REGISTRY],
    ['registry', NETWORK, OTHER_CONTRACT],
  ])('mismatched %s', async (_name, network, contractId) => {
    const { envelope, options } = await setup();
    const registry = new MemoryRegistry({ network, contractId });
    await failsWith(openDisclosure(envelope, { ...options, registry }), 'UNVERIFIABLE');
  });

  it('unexpected owner or token', async () => {
    const { envelope, options } = await setup();
    for (const expectation of [
      { owner: PEER, token: TOKEN },
      { owner: OWNER, token: OTHER_CONTRACT },
    ]) {
      await failsWith(verifyGrant(envelope, { ...options, expect: expectation }), 'UNVERIFIABLE');
    }
  });

  it.each<[string, (e: DisclosureEnvelope) => DisclosureEnvelope]>([
    ['ciphertext', (e) => ({ ...e, ciphertext: tamper(e.ciphertext) })],
    ['encapsulated key', (e) => ({ ...e, enc: tamper(e.enc) })],
    [
      'scope',
      (e) => ({
        ...e,
        descriptor: { ...e.descriptor, scope: { ...e.descriptor.scope, toLedger: 2_001 } },
      }),
    ],
    [
      'expiry',
      (e) => ({ ...e, descriptor: { ...e.descriptor, expiresAt: e.descriptor.expiresAt + 1 } }),
    ],
  ])('modified %s', async (_name, change) => {
    const { envelope, options } = await setup();
    await failsWith(openDisclosure(change(envelope), options), 'UNVERIFIABLE');
  });

  it('HPKE rejects a changed descriptor even if a commitment was registered for it', async () => {
    const { envelope, registry, options } = await setup();
    const descriptor = { ...envelope.descriptor, grantId: '11'.repeat(32) };
    const changed = { ...envelope, descriptor };
    await registry.grant({ ...descriptor, commitment: envelopeCommitment(changed) });
    await failsWith(openDisclosure(changed, options), 'DECRYPT_FAILED');
  });

  it.each([
    ['not JSON', '{'],
    ['an array', '[]'],
    ['missing fields', '{"version":1}'],
  ])('malformed envelope: %s', async (_name, input) => {
    const { options } = await setup();
    await failsWith(openDisclosure(input, options), 'MALFORMED');
  });

  it('rejects unknown fields, non-canonical base64 and oversized input', async () => {
    const { envelope } = await setup();
    expect(() => parseEnvelope({ ...envelope, extra: true })).toThrow(/unknown field/);
    expect(() => parseEnvelope({ ...envelope, enc: `${envelope.enc} ` })).toThrow(/base64/);
    expect(() => parseEnvelope(' '.repeat(200_000))).toThrow(/too large/);
  });

  it('unavailable registry', async () => {
    const { envelope, options } = await setup();
    const registry: RegistryReader = {
      network: NETWORK,
      contractId: REGISTRY,
      getGrant: async () => {
        throw new KeyholeError('REGISTRY_UNAVAILABLE', 'down');
      },
    };
    await failsWith(openDisclosure(envelope, { ...options, registry }), 'REGISTRY_UNAVAILABLE');
  });

  it('unregistered grant', async () => {
    const { envelope, options } = await setup();
    const registry = new MemoryRegistry({ network: NETWORK, contractId: REGISTRY });
    await failsWith(openDisclosure(envelope, { ...options, registry }), 'GRANT_NOT_FOUND');
  });

  it.each<[string, Partial<GrantRecord>, KeyholeErrorCode]>([
    ['an unknown status', { status: 'Paused' as GrantRecord['status'] }, 'UNVERIFIABLE'],
    ['a revoked flag with a stale status', { revoked: true }, 'GRANT_REVOKED'],
    ['another owner', { owner: PEER }, 'UNVERIFIABLE'],
    ['another expiry', { expiresAt: T0 + 9_999 }, 'UNVERIFIABLE'],
  ])('a registry record with %s', async (_name, change, expected) => {
    const { envelope, options, registry } = await setup();
    const altered: RegistryReader = {
      network: NETWORK,
      contractId: REGISTRY,
      getGrant: async (id) => ({ ...(await registry.getGrant(id)), ...change }),
    };
    await failsWith(openDisclosure(envelope, { ...options, registry: altered }), expected);
  });

  it('expires exactly at expiresAt', async () => {
    const { envelope, options, clock, descriptor } = await setup();
    clock.now = descriptor.expiresAt - 1;
    await expect(openDisclosure(envelope, options)).resolves.toBeDefined();
    clock.now = descriptor.expiresAt;
    await failsWith(openDisclosure(envelope, options), 'GRANT_EXPIRED');
  });

  it('blocks delivery unless the grant is active', async () => {
    const { envelope, registry, descriptor } = await setup();
    const send = vi.fn(async () => {});
    const options = { registry, transport: { send }, now: () => T0 };
    await deliverDisclosure(envelope, options);
    expect(send).toHaveBeenCalledTimes(1);
    await registry.revoke(OWNER, descriptor.grantId);
    await failsWith(deliverDisclosure(envelope, options), 'GRANT_REVOKED');
    expect(send).toHaveBeenCalledTimes(1);
  });
});

describe('auditDisclosure report', () => {
  it('summarizes scope and provenance without record contents', async () => {
    const { envelope, options } = await setup();
    const { report, disclosure } = await auditDisclosure(envelope, options);
    expect(report).toEqual({
      state: 'active',
      scope: { token: TOKEN, fromLedger: 1_000, toLedger: 2_000 },
      provenance: { 'adapter-verified': 1, 'holder-supplied': 1 },
      completeness: 'not-attested',
    });
    expect(disclosure?.records).toHaveLength(2);
  });

  it('keeps the states distinct', async () => {
    const { envelope, options, registry, descriptor, clock } = await setup();
    expect((await auditDisclosure('nope', options)).report.state).toBe('malformed');
    clock.now = descriptor.expiresAt;
    expect((await auditDisclosure(envelope, options)).report.state).toBe('expired');
    await registry.revoke(OWNER, descriptor.grantId);
    const revoked = await auditDisclosure(envelope, options);
    expect(revoked.report.state).toBe('revoked');
    expect(revoked.disclosure).toBeUndefined();
  });
});
