/**
 * Testnet walkthrough: register, read and revoke a grant on a deployed registry
 * with a throwaway key.
 *
 * The holder key is generated here, funded through Friendbot, and discarded when
 * the script ends. Nothing is written to disk. Testnet only.
 *
 *   KEYHOLE_REGISTRY_ID=C... STELLAR_RPC_URL=https://... npm run testnet
 *
 * Environment (names only, see .env.example):
 *   KEYHOLE_REGISTRY_ID         deployed keyhole-contract ID (required)
 *   STELLAR_RPC_URL             Stellar RPC endpoint (required)
 *   STELLAR_NETWORK_PASSPHRASE  defaults to the public testnet passphrase
 *   FRIENDBOT_URL               defaults to the public testnet Friendbot
 */
import { Keypair, Networks, StrKey, TransactionBuilder } from '@stellar/stellar-sdk';
import {
  KeyholeError,
  RpcRegistry,
  SyntheticTokenAdapter,
  auditDisclosure,
  deliverDisclosure,
  generateAuditorKeyPair,
  prepareGrant,
  sealDisclosure,
  syntheticRecordCommitment,
  type DisclosureRecord,
  type TransactionSigner,
} from '../../src/index.js';

function required(name: string): string {
  const value = process.env[name];
  if (value === undefined || value === '') {
    console.error(`Set ${name}. See examples/testnet/run.ts for the list of variables.`);
    process.exit(2);
  }
  return value;
}

const registryId = required('KEYHOLE_REGISTRY_ID');
const rpcUrl = required('STELLAR_RPC_URL');
const network = process.env.STELLAR_NETWORK_PASSPHRASE ?? Networks.TESTNET;
if (network !== Networks.TESTNET) {
  console.error('This script runs on testnet only.');
  process.exit(2);
}
const friendbot = process.env.FRIENDBOT_URL ?? 'https://friendbot.stellar.org';

const holder = Keypair.random();
const signer: TransactionSigner = {
  publicKey: holder.publicKey(),
  async signTransaction(transactionXdr, options) {
    const tx = TransactionBuilder.fromXDR(transactionXdr, options.networkPassphrase);
    tx.sign(holder);
    return tx.toXDR();
  },
};

console.log('Funding a throwaway holder account through Friendbot...');
const funded = await fetch(`${friendbot}?addr=${encodeURIComponent(holder.publicKey())}`);
if (!funded.ok) {
  console.error(`Friendbot answered ${funded.status}; cannot continue.`);
  process.exit(1);
}

const registry = new RpcRegistry({ network, contractId: registryId, rpcUrl, signer });
const token = StrKey.encodeContract(Buffer.alloc(32, 2));
const counterparty = StrKey.encodeEd25519PublicKey(Buffer.alloc(32, 4));
const auditorKey = await generateAuditorKeyPair();

const record: DisclosureRecord = {
  id: 'synthetic-1',
  token,
  ledger: 1_200,
  from: holder.publicKey(),
  to: counterparty,
  amount: '2500',
  opening: '5a'.repeat(32),
};
const adapter = new SyntheticTokenAdapter(
  token,
  new Map([[record.id, syntheticRecordCommitment(record, network)]]),
);

const descriptor = prepareGrant({
  network,
  registry: registryId,
  owner: holder.publicKey(),
  auditor: auditorKey.publicKey,
  token,
  scope: { fromLedger: 1_000, toLedger: 2_000 },
  expiresAt: Math.floor(Date.now() / 1000) + 3_600,
});
const { envelope, commitment } = await sealDisclosure(descriptor, [record]);

try {
  console.log('Registering the grant on testnet...');
  await registry.grant({
    owner: holder.publicKey(),
    grantId: descriptor.grantId,
    commitment,
    expiresAt: descriptor.expiresAt,
  });
  console.log('On-chain record:', await registry.getGrant(descriptor.grantId));

  let inbox = '';
  await deliverDisclosure(envelope, {
    registry,
    transport: {
      send: async (serialized) => {
        inbox = serialized;
      },
    },
  });
  const options = {
    registry,
    auditorKey,
    adapter,
    expect: { owner: holder.publicKey(), token },
  };
  const before = await auditDisclosure(inbox, options);
  console.log('Auditor report before revocation:', before.report);

  console.log('Revoking...');
  await registry.revoke(holder.publicKey(), descriptor.grantId);
  const after = await auditDisclosure(inbox, options);
  console.log('Auditor report after revocation:', after.report.state);
  if (before.report.state !== 'active' || after.report.state !== 'revoked') {
    console.error('Unexpected states: expected active, then revoked.');
    process.exit(1);
  }
  console.log('OK: the registry reported active, then revoked.');
} catch (error) {
  if (error instanceof KeyholeError) {
    console.error(`${error.code}: ${error.message}`);
    process.exit(1);
  }
  throw error;
}
