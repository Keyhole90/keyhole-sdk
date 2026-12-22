# Errors and report states

`KeyholeError.code` is one of:

| Code                   | Meaning                                                                          | Report state   |
| ---------------------- | -------------------------------------------------------------------------------- | -------------- |
| `MALFORMED`            | Input is not a well-formed descriptor, envelope, record or key                   | `malformed`    |
| `TOO_LARGE`            | A fixed size limit is exceeded                                                   | `malformed`    |
| `OUT_OF_SCOPE`         | A record falls outside the granted scope                                         | `unverifiable` |
| `REGISTRY_UNAVAILABLE` | The registry could not be reached or gave no usable answer                       | `inaccessible` |
| `GRANT_NOT_FOUND`      | No grant with this ID                                                            | `unverifiable` |
| `GRANT_EXPIRED`        | The grant reached its expiry                                                     | `expired`      |
| `GRANT_REVOKED`        | The holder revoked it                                                            | `revoked`      |
| `UNVERIFIABLE`         | The envelope or records do not match the grant, expectations or adapter evidence | `unverifiable` |
| `WRONG_AUDITOR`        | The envelope is for a different auditor key                                      | `unverifiable` |
| `DECRYPT_FAILED`       | Authenticated decryption failed                                                  | `unverifiable` |
| `REGISTRY_REJECTED`    | The contract rejected `grant` or `revoke` (the message names the contract error) | `unverifiable` |
| `SUBMIT_FAILED`        | A signed transaction was not confirmed                                           | `inaccessible` |

Contract error names are in `CONTRACT_ERRORS`: 1 `DuplicateId`, 2 `InvalidCommitment`, 3 `ExpiryInPast`, 4 `LifetimeTooLong`, 5 `NotFound`, 6 `NotOwner`, 7 `InvalidConfig`.
