/**
 * Confidential-token adapters.
 *
 * No real confidential-token implementation is supported yet. The only adapter
 * here is a synthetic one that exercises the same interface with made-up data.
 */
import { fromHex, lengthPrefixed, sha256, text, toHex, u32 } from './encoding.js';
import { address, contractId, hex32, integer, malformed, object, string } from './validate.js';

/** One disclosed transfer. `amount` is a decimal string in the token's base units. */
export interface DisclosureRecord {
  id: string;
  token: string;
  ledger: number;
  from: string;
  to: string;
  amount: string;
  /** Adapter-specific evidence, hex. For the synthetic adapter, the blinding value. */
  opening?: string;
}

/** Who stands behind a record. */
export type Provenance = 'holder-supplied' | 'adapter-verified';

export type RecordCheck =
  /** The adapter verified the record against evidence it obtained independently. */
  | { result: 'verified' }
  /** The adapter has nothing to check this record against. */
  | { result: 'unsupported' }
  /** The record contradicts the adapter's evidence. */
  | { result: 'mismatch'; reason: string };

export interface ConfidentialTokenAdapter {
  readonly id: string;
  readonly version: string;
  checkRecord(record: DisclosureRecord, context: { network: string }): Promise<RecordCheck>;
}

const I128_MAX = (1n << 127n) - 1n;

export function parseRecord(value: unknown): DisclosureRecord {
  const r = object(value, 'record', ['id', 'token', 'ledger', 'from', 'to', 'amount'], ['opening']);
  const amount = string(r.amount, 'record.amount', 40);
  if (!/^(0|[1-9][0-9]*)$/.test(amount) || BigInt(amount) > I128_MAX) {
    malformed('record.amount must be a non-negative i128 decimal string');
  }
  const record: DisclosureRecord = {
    id: string(r.id, 'record.id', 128),
    token: contractId(r.token, 'record.token'),
    ledger: integer(r.ledger, 'record.ledger', 1, 0xffff_ffff),
    from: address(r.from, 'record.from'),
    to: address(r.to, 'record.to'),
    amount,
  };
  if (r.opening !== undefined) record.opening = hex32(r.opening, 'record.opening');
  return record;
}

/** Hash commitment the synthetic token "publishes" for a record. Not a real token scheme. */
export function syntheticRecordCommitment(record: DisclosureRecord, network: string): string {
  const r = parseRecord(record);
  if (r.opening === undefined) malformed('synthetic records need an opening to be committed');
  return toHex(
    sha256(
      lengthPrefixed(
        text('keyhole/synthetic-record/v1'),
        text(network),
        text(r.id),
        text(r.token),
        u32(r.ledger),
        text(r.from),
        text(r.to),
        text(r.amount),
        fromHex(r.opening),
      ),
    ),
  );
}

/**
 * Synthetic fixture adapter. `published` maps record IDs to commitments, standing
 * in for what a confidential token would expose publicly. It proves nothing about
 * any real asset.
 */
export class SyntheticTokenAdapter implements ConfidentialTokenAdapter {
  readonly id = 'keyhole-synthetic';
  readonly version = '1';

  constructor(
    private readonly token: string,
    private readonly published: ReadonlyMap<string, string>,
  ) {}

  async checkRecord(record: DisclosureRecord, context: { network: string }): Promise<RecordCheck> {
    const expected = this.published.get(record.id);
    if (record.token !== this.token || expected === undefined || record.opening === undefined) {
      return { result: 'unsupported' };
    }
    if (syntheticRecordCommitment(record, context.network) !== expected) {
      return { result: 'mismatch', reason: 'record does not open its published commitment' };
    }
    return { result: 'verified' };
  }
}
