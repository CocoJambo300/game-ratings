export class AccessDeniedError extends Error {
  constructor(message = 'Нет доступа') {
    super(message);
    this.name = 'AccessDeniedError';
  }
}

export class DataError extends Error {
  /** Machine-readable code, e.g. NOT_FOUND, VALIDATION, NETWORK. */
  readonly code: string;

  constructor(message: string, code = 'UNKNOWN') {
    super(message);
    this.name = 'DataError';
    this.code = code;
  }
}

/** Human-readable Russian message for any thrown value. */
export function errorMessage(e: unknown): string {
  if (e instanceof AccessDeniedError) return 'Нет доступа';
  if (e instanceof DataError) return e.message;
  if (e instanceof Error && e.message) return `Что-то пошло не так: ${e.message}`;
  return 'Что-то пошло не так';
}
