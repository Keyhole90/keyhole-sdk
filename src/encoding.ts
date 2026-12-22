/** Small deterministic byte encoding used for commitments. */
import { hash } from '@stellar/stellar-sdk';
import { KeyholeError } from './errors.js';

const utf8 = new TextEncoder();

export function text(value: string): Uint8Array {
  return utf8.encode(value);
}

export function u32(value: number): Uint8Array {
  const out = new Uint8Array(4);
  new DataView(out.buffer).setUint32(0, value, false);
  return out;
}

export function u64(value: number): Uint8Array {
  const out = new Uint8Array(8);
  new DataView(out.buffer).setBigUint64(0, BigInt(value), false);
  return out;
}

/** Concatenate fields, each prefixed with its length as a big-endian u32. */
export function lengthPrefixed(...fields: Uint8Array[]): Uint8Array {
  const total = fields.reduce((sum, field) => sum + 4 + field.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const field of fields) {
    out.set(u32(field.length), offset);
    out.set(field, offset + 4);
    offset += 4 + field.length;
  }
  return out;
}

export function sha256(bytes: Uint8Array): Uint8Array {
  return new Uint8Array(hash(Buffer.from(bytes)));
}

export function toHex(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString('hex');
}

export function fromHex(value: string): Uint8Array {
  if (value.length % 2 !== 0 || !/^[0-9a-f]*$/.test(value)) {
    throw new KeyholeError('MALFORMED', 'expected lowercase hex');
  }
  return new Uint8Array(Buffer.from(value, 'hex'));
}

export function toBase64(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString('base64');
}

export function fromBase64(value: string): Uint8Array {
  const bytes = Buffer.from(value, 'base64');
  // Buffer ignores invalid characters, so require the canonical form.
  if (bytes.toString('base64') !== value) {
    throw new KeyholeError('MALFORMED', 'expected canonical base64');
  }
  return new Uint8Array(bytes);
}

export function randomHex32(): string {
  return toHex(crypto.getRandomValues(new Uint8Array(32)));
}
