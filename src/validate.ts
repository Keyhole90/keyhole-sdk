/** Strict shape checks for untrusted JSON. */
import { StrKey } from '@stellar/stellar-sdk';
import { KeyholeError } from './errors.js';

export function malformed(message: string): never {
  throw new KeyholeError('MALFORMED', message);
}

/** Require a plain object with exactly the listed keys (optional keys may be absent). */
export function object(
  value: unknown,
  what: string,
  required: readonly string[],
  optional: readonly string[] = [],
): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    malformed(`${what} must be an object`);
  }
  const record = value as Record<string, unknown>;
  for (const key of required) {
    if (!Object.hasOwn(record, key)) malformed(`${what} is missing "${key}"`);
  }
  for (const key of Object.keys(record)) {
    if (!required.includes(key) && !optional.includes(key)) {
      malformed(`${what} has unknown field "${key}"`);
    }
  }
  return record;
}

export function string(value: unknown, what: string, maxLength: number): string {
  if (typeof value !== 'string' || value.length === 0 || value.length > maxLength) {
    malformed(`${what} must be a string of 1 to ${maxLength} characters`);
  }
  return value;
}

export function integer(value: unknown, what: string, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < min || value > max) {
    malformed(`${what} must be an integer from ${min} to ${max}`);
  }
  return value;
}

export function hex32(value: unknown, what: string): string {
  if (typeof value !== 'string' || !/^[0-9a-f]{64}$/.test(value)) {
    malformed(`${what} must be 32 bytes of lowercase hex`);
  }
  return value;
}

export function contractId(value: unknown, what: string): string {
  if (typeof value !== 'string' || !StrKey.isValidContract(value)) {
    malformed(`${what} must be a contract ID (C...)`);
  }
  return value;
}

export function address(value: unknown, what: string): string {
  if (
    typeof value !== 'string' ||
    !(StrKey.isValidEd25519PublicKey(value) || StrKey.isValidContract(value))
  ) {
    malformed(`${what} must be a G... or C... address`);
  }
  return value;
}
