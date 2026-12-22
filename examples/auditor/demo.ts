/**
 * Local holder-to-auditor walkthrough with synthetic data. No network, no keys on
 * disk. Run with `npm run demo`.
 */
import { StrKey } from '@stellar/stellar-sdk';
import {
  MemoryRegistry,
  SyntheticTokenAdapter,
  auditDisclosure,
  deliverDisclosure,
  generateAuditorKeyPair,
  prepareGrant,
  sealDisclosure,
  syntheticRecordCommitment,
  type DisclosureRecord,
} from '../../src/index.js';

const network = 'Standalone Network ; February 2017';
const registryId = StrKey.encodeContract(Buffer.alloc(32, 1));
const token = StrKey.encodeContract(Buffer.alloc(32, 2));
const owner = StrKey.encodeEd25519PublicKey(Buffer.alloc(32, 3));
const counterparty = StrKey.encodeEd25519PublicKey(Buffer.alloc(32, 4));

const registry = new MemoryRegistry({ network, contractId: registryId });
// The auditor generates this and gives the holder the public key over a trusted channel.
const auditorKey = await generateAuditorKeyPair();

const first: DisclosureRecord = {
  id: 'synthetic-1',
  token,
  ledger: 1_200,
  from: owner,
  to: counterparty,
  amount: '2500',
  opening: '5a'.repeat(32),
};
const records: DisclosureRecord[] = [
  first,
  { id: 'synthetic-2', token, ledger: 1_300, from: counterparty, to: owner, amount: '40' },
];
const adapter = new SyntheticTokenAdapter(
  token,
  new Map([[first.id, syntheticRecordCommitment(first, network)]]),
);

// Holder: describe, seal, register, deliver.
const descriptor = prepareGrant({
  network,
  registry: registryId,
  owner,
  auditor: auditorKey.publicKey,
  token,
  scope: { fromLedger: 1_000, toLedger: 2_000 },
  expiresAt: Math.floor(Date.now() / 1000) + 3_600,
});
const { envelope, commitment } = await sealDisclosure(descriptor, records);
const registration = {
  owner,
  grantId: descriptor.grantId,
  commitment,
  expiresAt: descriptor.expiresAt,
};
await registry.grant(registration);
console.log('Public on chain:', registration);

let inbox = '';
const transport = {
  send: async (serialized: string) => {
    inbox = serialized;
  },
};
await deliverDisclosure(envelope, { registry, transport });

// Auditor: verify and open.
const options = { registry, auditorKey, adapter, expect: { owner, token } };
const before = await auditDisclosure(inbox, options);
console.log('Auditor report:', before.report);
for (const { record, provenance } of before.disclosure?.records ?? []) {
  console.log(`  ${record.id} ledger ${record.ledger} amount ${record.amount} [${provenance}]`);
}

// Holder revokes: further delivery and SDK access are refused.
await registry.revoke(owner, descriptor.grantId);
console.log('After revocation:', (await auditDisclosure(inbox, options)).report.state);
await deliverDisclosure(envelope, { registry, transport }).catch((error: Error) => {
  console.log('Delivery blocked:', error.message);
});
console.log('Note: an auditor who already saw the plaintext can still keep it.');
