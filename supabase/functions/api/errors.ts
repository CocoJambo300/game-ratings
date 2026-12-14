export type ErrorCode =
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'NOT_CONFIGURED'
  | 'VALIDATION'
  | 'NOT_FOUND'
  | 'BAD_REQUEST'
  | 'INTERNAL';

const STATUS: Record<ErrorCode, number> = {
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_CONFIGURED: 503,
  VALIDATION: 400,
  NOT_FOUND: 404,
  BAD_REQUEST: 400,
  INTERNAL: 500,
};

/** An expected failure whose message is safe to show to the user (in Russian). */
export class ApiError extends Error {
  readonly code: ErrorCode;
  readonly status: number;

  constructor(code: ErrorCode, message: string) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = STATUS[code];
  }
}

export function rejectInvalid(errors: Record<string, string>): void {
  const messages = Object.values(errors);
  if (messages.length > 0) throw new ApiError('VALIDATION', messages.join('; '));
}
