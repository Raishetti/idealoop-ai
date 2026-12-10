import { HttpException, HttpStatus } from '@nestjs/common';

export interface ErrorDetail {
  field?: string;
  issue: string;
}

/** Business error with a stable machine-readable code (api-design §2.1–2.2). */
export class AppException extends HttpException {
  constructor(
    public readonly code: string,
    message: string,
    status: HttpStatus,
    public readonly details?: ErrorDetail[],
  ) {
    super({ code, message, details }, status);
  }
}

export const Errors = {
  notFound: (what = 'Resource') => new AppException('NOT_FOUND', `${what} not found.`, HttpStatus.NOT_FOUND),
  forbidden: (message = 'You do not have permission to do this.') =>
    new AppException('AUTH_FORBIDDEN', message, HttpStatus.FORBIDDEN),
  unauthenticated: (message = 'Sign in to continue.') =>
    new AppException('AUTH_UNAUTHENTICATED', message, HttpStatus.UNAUTHORIZED),
  validation: (message: string, details?: ErrorDetail[]) =>
    new AppException('VALIDATION_ERROR', message, HttpStatus.BAD_REQUEST, details),
  conflict: (code: string, message: string) => new AppException(code, message, HttpStatus.CONFLICT),
  rule: (code: string, message: string, details?: ErrorDetail[]) =>
    new AppException(code, message, HttpStatus.UNPROCESSABLE_ENTITY, details),
  locked: (message: string) => new AppException('AUTH_ACCOUNT_LOCKED', message, 423 as HttpStatus),
  rateLimited: (message: string) => new AppException('RATE_LIMITED', message, HttpStatus.TOO_MANY_REQUESTS),
};
