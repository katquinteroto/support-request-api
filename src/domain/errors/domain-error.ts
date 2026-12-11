export type DomainErrorCode =
  | 'VALIDATION_ERROR'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'INVALID_TRANSITION';

export class DomainError extends Error {
  readonly code: DomainErrorCode;
  readonly statusCode: number;
  readonly fieldErrors?: Readonly<Record<string, string>>;

  constructor(
    message: string,
    code: DomainErrorCode,
    statusCode: number,
    fieldErrors?: Readonly<Record<string, string>>
  ) {
    super(message);
    this.name = 'DomainError';
    this.code = code;
    this.statusCode = statusCode;
    if (fieldErrors) {
      this.fieldErrors = fieldErrors;
    }
  }
}
