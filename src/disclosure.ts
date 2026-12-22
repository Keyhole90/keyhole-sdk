/**
 * Sealing, verifying and opening disclosure bundles.
 *
 * Encryption is HPKE (RFC 9180) base mode: DHKEM(X25519, HKDF-SHA256),
 * HKDF-SHA256, AES-256-GCM, with the canonical descriptor as associated data.
 * Base mode does not authenticate the sender. Authenticity comes from the
 * registry: the owner authorized a commitment to this exact descriptor and
 * ciphertext, and nothing is opened unless that commitment matches.
 */
import { Aes256Gcm, CipherSuite, DhkemX25519HkdfSha256, HkdfSha256 } from '@hpke/core';
import { parseRecord } from './adapter.js';
import type { ConfidentialTokenAdapter, DisclosureRecord, Provenance } from './adapter.js';
import { computeCommitment, encodeDescriptor, parseDescriptor } from './descriptor.js';
import type { GrantDescriptor } from './descriptor.js';
import { fromBase64, fromHex, lengthPrefixed, sha256, text, toBase64, toHex } from './encoding.js';
import { KeyholeError } from './errors.js';
import type { GrantRecord, RegistryReader } from './registry.js';
import { malformed, object, string } from './validate.js';

export const ENVELOPE_VERSION = 1;
export const ENVELOPE_SUITE = 'HPKE-X25519-HKDFSHA256-AES256GCM';
/** Largest plaintext bundle, in bytes. */
export const MAX_BUNDLE_BYTES = 64 * 1024;

const HPKE_INFO = 'keyhole/hpke/v1';
const CIPHERTEXT_DOMAIN = 'keyhole/envelope/v1';
const GCM_TAG_BYTES = 16;
const MAX_ENVELOPE_CHARS = 2 * (MAX_BUNDLE_BYTES + 4096);

/** The sealed bundle. Deliver it over a private channel: the descriptor is readable. */
export interface DisclosureEnvelope {
  version: 1;
  suite: typeof ENVELOPE_SUITE;
  descriptor: GrantDescriptor;
  /** HPKE encapsulated key, base64. */
  enc: string;
  /** AEAD ciphertext, base64. */
  ciphertext: string;
}

/** An auditor's X25519 key pair. Keep `privateKey` out of source control and logs. */
export interface AuditorKeyPair {
  /** 32 bytes, hex. Share this with holders over a trusted channel. */
  publicKey: string;
  /** 32 raw bytes. */
  privateKey: Uint8Array;
}

export interface SealedDisclosure {
  envelope: DisclosureEnvelope;
  /** Hex commitment to register on chain with the grant. */
  commitment: string;
}

export interface GrantVerification {
  descriptor: GrantDescriptor;
  commitment: string;
  grant: GrantRecord;
}

export interface VerifyOptions {
  registry: RegistryReader;
  /** What the auditor already knows, independently of the envelope. */
  expect: { owner: string; token: string };
  /** Clock in Unix seconds, used as a second expiry check. */
  now?: () => number;
}

export interface OpenOptions extends VerifyOptions {
  auditorKey: AuditorKeyPair;
  /** Without an adapter every record is labelled holder-supplied. */
  adapter?: ConfidentialTokenAdapter;
}

export interface OpenedDisclosure extends GrantVerification {
  records: { record: DisclosureRecord; provenance: Provenance }[];
  /** A partial disclosure never shows that no other activity exists. */
  completeness: 'not-attested';
}

/** The integrator's private delivery channel. */
export interface EnvelopeTransport {
  send(serializedEnvelope: string, descriptor: GrantDescriptor): Promise<void>;
}

function suite(): CipherSuite {
  return new CipherSuite({
    kem: new DhkemX25519HkdfSha256(),
    kdf: new HkdfSha256(),
    aead: new Aes256Gcm(),
  });
}

function arrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return new Uint8Array(bytes).buffer;
}

export async function generateAuditorKeyPair(): Promise<AuditorKeyPair> {
  const hpke = suite();
  const pair = await hpke.kem.generateKeyPair();
  return {
    publicKey: toHex(new Uint8Array(await hpke.kem.serializePublicKey(pair.publicKey))),
    privateKey: new Uint8Array(await hpke.kem.serializePrivateKey(pair.privateKey)),
  };
}

/** Digest of the encrypted parts, which the on-chain commitment binds. */
export function ciphertextDigest(envelope: Pick<DisclosureEnvelope, 'enc' | 'ciphertext'>) {
  return sha256(
    lengthPrefixed(
      text(CIPHERTEXT_DOMAIN),
      fromBase64(envelope.enc),
      fromBase64(envelope.ciphertext),
    ),
  );
}

/** The commitment this envelope must match on chain. */
export function envelopeCommitment(envelope: DisclosureEnvelope): string {
  return computeCommitment(envelope.descriptor, ciphertextDigest(envelope));
}

function checkScope(records: DisclosureRecord[], descriptor: GrantDescriptor): void {
  const { fromLedger, toLedger, maxRecords } = descriptor.scope;
  if (records.length > maxRecords) {
    throw new KeyholeError('TOO_LARGE', `grant allows at most ${maxRecords} records`);
  }
  const seen = new Set<string>();
  for (const record of records) {
    if (seen.has(record.id)) malformed(`duplicate record id "${record.id}"`);
    seen.add(record.id);
    const outside =
      record.token !== descriptor.token
        ? 'a different token'
        : record.ledger < fromLedger || record.ledger > toLedger
          ? 'outside the ledger range'
          : record.from !== descriptor.owner && record.to !== descriptor.owner
            ? 'not a transfer of the grant owner'
            : undefined;
    if (outside !== undefined) {
      throw new KeyholeError('OUT_OF_SCOPE', `record "${record.id}" is ${outside}`);
    }
  }
}

/**
 * Seal records for the auditor named in the descriptor. Register the returned
 * commitment on chain before delivering the envelope. Sealing is randomized, so
 * a re-sealed bundle needs a new grant.
 */
export async function sealDisclosure(
  descriptor: GrantDescriptor,
  records: readonly DisclosureRecord[],
): Promise<SealedDisclosure> {
  const checked = parseDescriptor(descriptor);
  const parsed = records.map(parseRecord);
  checkScope(parsed, checked);
  const plaintext = text(JSON.stringify({ records: parsed }));
  if (plaintext.length > MAX_BUNDLE_BYTES) {
    throw new KeyholeError('TOO_LARGE', `bundle exceeds ${MAX_BUNDLE_BYTES} bytes`);
  }
  const hpke = suite();
  let sealed;
  try {
    const recipientPublicKey = await hpke.kem.deserializePublicKey(
      arrayBuffer(fromHex(checked.auditor)),
    );
    sealed = await hpke.seal(
      { recipientPublicKey, info: arrayBuffer(text(HPKE_INFO)) },
      arrayBuffer(plaintext),
      arrayBuffer(encodeDescriptor(checked)),
    );
  } catch (cause) {
    // For example a low-order X25519 point supplied as the auditor key.
    throw new KeyholeError('MALFORMED', 'cannot encrypt to this auditor key', { cause });
  }
  const envelope: DisclosureEnvelope = {
    version: ENVELOPE_VERSION,
    suite: ENVELOPE_SUITE,
    descriptor: checked,
    enc: toBase64(new Uint8Array(sealed.enc)),
    ciphertext: toBase64(new Uint8Array(sealed.ct)),
  };
  return { envelope, commitment: envelopeCommitment(envelope) };
}

export function serializeEnvelope(envelope: DisclosureEnvelope): string {
  return JSON.stringify(envelope);
}

/** Parse and validate an untrusted envelope (JSON string or object). */
export function parseEnvelope(input: unknown): DisclosureEnvelope {
  let value = input;
  if (typeof input === 'string') {
    if (input.length > MAX_ENVELOPE_CHARS) {
      throw new KeyholeError('TOO_LARGE', 'envelope is too large');
    }
    try {
      value = JSON.parse(input);
    } catch (cause) {
      throw new KeyholeError('MALFORMED', 'envelope is not valid JSON', { cause });
    }
  }
  const e = object(value, 'envelope', ['version', 'suite', 'descriptor', 'enc', 'ciphertext']);
  if (e.version !== ENVELOPE_VERSION) malformed('unsupported envelope version');
  if (e.suite !== ENVELOPE_SUITE) malformed('unsupported cipher suite');
  const enc = string(e.enc, 'enc', 64);
  const ciphertext = string(e.ciphertext, 'ciphertext', MAX_ENVELOPE_CHARS);
  if (fromBase64(enc).length !== 32) malformed('enc must be 32 bytes');
  const length = fromBase64(ciphertext).length;
  if (length <= GCM_TAG_BYTES || length > MAX_BUNDLE_BYTES + GCM_TAG_BYTES) {
    malformed('ciphertext has an impossible length');
  }
  return {
    version: ENVELOPE_VERSION,
    suite: ENVELOPE_SUITE,
    descriptor: parseDescriptor(e.descriptor),
    enc,
    ciphertext,
  };
}

/** Check that the registry holds an active grant for exactly this envelope. */
async function checkRegistry(
  envelope: DisclosureEnvelope,
  registry: RegistryReader,
  now: () => number,
): Promise<GrantVerification> {
  const { descriptor } = envelope;
  if (descriptor.network !== registry.network) {
    throw new KeyholeError('UNVERIFIABLE', 'envelope is for a different network');
  }
  if (descriptor.registry !== registry.contractId) {
    throw new KeyholeError('UNVERIFIABLE', 'envelope is for a different registry contract');
  }
  const commitment = envelopeCommitment(envelope);
  const grant = await registry.getGrant(descriptor.grantId);
  if (grant.owner !== descriptor.owner) {
    throw new KeyholeError('UNVERIFIABLE', 'registry grant has a different owner');
  }
  if (grant.commitment !== commitment) {
    throw new KeyholeError('UNVERIFIABLE', 'envelope does not match the registered commitment');
  }
  if (grant.expiresAt !== descriptor.expiresAt) {
    throw new KeyholeError('UNVERIFIABLE', 'registry grant has a different expiry');
  }
  if (grant.revoked || grant.status === 'Revoked') {
    throw new KeyholeError('GRANT_REVOKED', 'the owner revoked this grant');
  }
  if (grant.status === 'Expired' || now() >= grant.expiresAt) {
    throw new KeyholeError('GRANT_EXPIRED', 'this grant has expired');
  }
  // Registry clients are injectable: only an explicit `Active` lets a bundle through.
  if (grant.status !== 'Active') {
    throw new KeyholeError('UNVERIFIABLE', 'registry reported an unknown grant status');
  }
  return { descriptor, commitment, grant };
}

const systemClock = (): number => Math.floor(Date.now() / 1000);

/**
 * Verify an envelope against the registry without decrypting it. Resolves only
 * for an active grant that matches; every other state throws a `KeyholeError`.
 */
export async function verifyGrant(
  input: unknown,
  options: VerifyOptions,
): Promise<GrantVerification> {
  const envelope = parseEnvelope(input);
  if (envelope.descriptor.owner !== options.expect.owner) {
    throw new KeyholeError('UNVERIFIABLE', 'envelope is not from the expected owner');
  }
  if (envelope.descriptor.token !== options.expect.token) {
    throw new KeyholeError('UNVERIFIABLE', 'envelope is not for the expected token');
  }
  return checkRegistry(envelope, options.registry, options.now ?? systemClock);
}

/** Verify the grant, decrypt, enforce the scope and label each record's provenance. */
export async function openDisclosure(
  input: unknown,
  options: OpenOptions,
): Promise<OpenedDisclosure> {
  const envelope = parseEnvelope(input);
  const { descriptor } = envelope;
  if (descriptor.auditor !== options.auditorKey.publicKey) {
    throw new KeyholeError('WRONG_AUDITOR', 'envelope is addressed to a different auditor key');
  }
  const verification = await verifyGrant(envelope, options);

  const hpke = suite();
  let plaintext: ArrayBuffer;
  try {
    const recipientKey = await hpke.kem.deserializePrivateKey(
      arrayBuffer(options.auditorKey.privateKey),
    );
    plaintext = await hpke.open(
      {
        recipientKey,
        enc: arrayBuffer(fromBase64(envelope.enc)),
        info: arrayBuffer(text(HPKE_INFO)),
      },
      arrayBuffer(fromBase64(envelope.ciphertext)),
      arrayBuffer(encodeDescriptor(descriptor)),
    );
  } catch (cause) {
    throw new KeyholeError('DECRYPT_FAILED', 'could not decrypt the bundle', { cause });
  }

  let bundle: unknown;
  try {
    bundle = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(plaintext));
  } catch (cause) {
    throw new KeyholeError('MALFORMED', 'bundle is not valid JSON', { cause });
  }
  const { records: raw } = object(bundle, 'bundle', ['records']);
  if (!Array.isArray(raw)) malformed('bundle.records must be an array');
  // The holder chose the contents, so the scope is enforced again on this side.
  const records = raw.map(parseRecord);
  checkScope(records, descriptor);

  const labelled: OpenedDisclosure['records'] = [];
  for (const record of records) {
    const check = await options.adapter?.checkRecord(record, { network: descriptor.network });
    if (check?.result === 'mismatch') {
      throw new KeyholeError('UNVERIFIABLE', `record "${record.id}": ${check.reason}`);
    }
    labelled.push({
      record,
      provenance: check?.result === 'verified' ? 'adapter-verified' : 'holder-supplied',
    });
  }
  return { ...verification, records: labelled, completeness: 'not-attested' };
}

/**
 * Holder-side delivery: check the grant is registered, matching and active
 * immediately before handing the envelope to the transport.
 */
export async function deliverDisclosure(
  input: unknown,
  options: { registry: RegistryReader; transport: EnvelopeTransport; now?: () => number },
): Promise<GrantVerification> {
  const envelope = parseEnvelope(input);
  const verification = await checkRegistry(envelope, options.registry, options.now ?? systemClock);
  await options.transport.send(serializeEnvelope(envelope), envelope.descriptor);
  return verification;
}
