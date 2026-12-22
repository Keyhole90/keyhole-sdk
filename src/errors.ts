/** Every failure the SDK reports, so callers can tell the states apart. */
export type KeyholeErrorCode =
  /** Input is not a well-formed descriptor, envelope, record or key. */
  | 'MALFORMED'
  /** Records or bundle exceed a fixed SDK limit. */
  | 'TOO_LARGE'
  /** A record falls outside the granted scope. */
  | 'OUT_OF_SCOPE'
  /** The registry could not be reached or gave no usable answer. */
  | 'REGISTRY_UNAVAILABLE'
  /** The registry has no grant with this ID. */
  | 'GRANT_NOT_FOUND'
  /** The grant has reached its expiry. */
  | 'GRANT_EXPIRED'
  /** The owner revoked the grant. */
  | 'GRANT_REVOKED'
  /** The envelope or its records do not match the grant, expectations or adapter evidence. */
  | 'UNVERIFIABLE'
  /** The envelope is addressed to a different auditor key. */
  | 'WRONG_AUDITOR'
  /** Authenticated decryption failed. */
  | 'DECRYPT_FAILED'
  /** The registry contract rejected a `grant` or `revoke` call. */
  | 'REGISTRY_REJECTED'
  /** A signed transaction was not confirmed as successful. */
  | 'SUBMIT_FAILED';

export class KeyholeError extends Error {
  override readonly name = 'KeyholeError';

  constructor(
    readonly code: KeyholeErrorCode,
    message: string,
    options?: { cause?: unknown },
  ) {
    super(message, options);
  }
}
