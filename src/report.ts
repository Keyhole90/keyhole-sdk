/** A plain, loggable summary of what an auditor could establish. */
import type { Provenance } from './adapter.js';
import { openDisclosure, parseEnvelope } from './disclosure.js';
import type { OpenOptions, OpenedDisclosure } from './disclosure.js';
import { KeyholeError } from './errors.js';
import type { KeyholeErrorCode } from './errors.js';

/** The states an integrator must treat differently. */
export type VerificationState =
  'active' | 'expired' | 'revoked' | 'malformed' | 'inaccessible' | 'unverifiable';

const STATES: Record<KeyholeErrorCode, VerificationState> = {
  MALFORMED: 'malformed',
  TOO_LARGE: 'malformed',
  REGISTRY_UNAVAILABLE: 'inaccessible',
  SUBMIT_FAILED: 'inaccessible',
  GRANT_EXPIRED: 'expired',
  GRANT_REVOKED: 'revoked',
  OUT_OF_SCOPE: 'unverifiable',
  GRANT_NOT_FOUND: 'unverifiable',
  UNVERIFIABLE: 'unverifiable',
  WRONG_AUDITOR: 'unverifiable',
  DECRYPT_FAILED: 'unverifiable',
  REGISTRY_REJECTED: 'unverifiable',
};

export interface VerificationReport {
  state: VerificationState;
  /** Present when the state is not `active`. */
  failure?: { code: KeyholeErrorCode; message: string };
  scope?: { token: string; fromLedger: number; toLedger: number };
  /** Record counts by provenance. Amounts and parties are left out on purpose. */
  provenance?: Record<Provenance, number>;
  completeness: 'not-attested';
}

/**
 * Like `openDisclosure`, but returns expected failures as data instead of
 * throwing. `disclosure` is present only when the state is `active`.
 */
export async function auditDisclosure(
  input: unknown,
  options: OpenOptions,
): Promise<{ report: VerificationReport; disclosure?: OpenedDisclosure }> {
  let scope: VerificationReport['scope'];
  try {
    const envelope = parseEnvelope(input);
    const { token, scope: range } = envelope.descriptor;
    scope = { token, fromLedger: range.fromLedger, toLedger: range.toLedger };
    const disclosure = await openDisclosure(envelope, options);
    const provenance = { 'holder-supplied': 0, 'adapter-verified': 0 };
    for (const entry of disclosure.records) provenance[entry.provenance] += 1;
    return {
      report: { state: 'active', scope, provenance, completeness: 'not-attested' },
      disclosure,
    };
  } catch (error) {
    if (!(error instanceof KeyholeError)) throw error;
    return {
      report: {
        state: STATES[error.code],
        failure: { code: error.code, message: error.message },
        ...(scope && { scope }),
        completeness: 'not-attested',
      },
    };
  }
}
