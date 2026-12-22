/**
 * Regenerate test/fixtures/vectors.json. Synthetic data only — no secrets.
 * Run: npx tsx scripts/gen-vectors.ts
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { StrKey } from '@stellar/stellar-sdk';
import { computeCommitment, encodeDescriptor, type GrantDescriptor } from '../src/descriptor.js';
import { toHex } from '../src/encoding.js';

const descriptor: GrantDescriptor = {
  version: 1,
  network: 'Test SDF Network ; September 2015',
  registry: StrKey.encodeContract(Buffer.alloc(32, 1)),
  grantId: '11'.repeat(32),
  owner: StrKey.encodeEd25519PublicKey(Buffer.alloc(32, 4)),
  auditor: '22'.repeat(32),
  token: StrKey.encodeContract(Buffer.alloc(32, 2)),
  scope: {
    kind: 'ledger-range',
    fromLedger: 1_000,
    toLedger: 2_000,
    maxRecords: 100,
  },
  expiresAt: 1_800_000_000 + 3_600,
  salt: '33'.repeat(32),
};

const ciphertextDigest = Buffer.alloc(32, 0x44);
const out = {
  descriptor,
  ciphertextDigest: toHex(ciphertextDigest),
  encodedDescriptor: Buffer.from(encodeDescriptor(descriptor)).toString('hex'),
  commitment: computeCommitment(descriptor, ciphertextDigest),
};

const dest = join(
  dirname(fileURLToPath(import.meta.url)),
  '..',
  'test',
  'fixtures',
  'vectors.json',
);
mkdirSync(dirname(dest), { recursive: true });
writeFileSync(dest, `${JSON.stringify(out, null, 2)}\n`);
console.log(`wrote ${dest}`);
