/**
 * Base class for errors that carry a message meant for the person using the app (a rule they broke, a state that
 * changed under them). Actions turn these into a friendly failure; anything else is a bug and keeps propagating.
 */
export class DomainError extends Error {
  readonly code: string;

  constructor(message: string, code = "DOMAIN_ERROR") {
    super(message);
    this.name = new.target.name;
    this.code = code;
  }
}

export function isDomainError(error: unknown): error is DomainError {
  return error instanceof DomainError;
}
