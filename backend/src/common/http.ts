import {
  ArgumentsHost,
  CallHandler,
  Catch,
  ExceptionFilter,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  NestInterceptor,
  NestMiddleware,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import { NextFunction, Request, Response } from 'express';
import { Observable, map } from 'rxjs';
import { QueryFailedError } from 'typeorm';

export interface RequestWithId extends Request {
  requestId?: string;
}

/** Assigns a request id (or accepts a sane incoming one) and echoes it in the response header. */
@Injectable()
export class RequestIdMiddleware implements NestMiddleware {
  use(req: RequestWithId, res: Response, next: NextFunction) {
    const incoming = req.header('x-request-id');
    req.requestId = incoming && /^[\w-]{8,64}$/.test(incoming) ? incoming : randomUUID();
    res.setHeader('x-request-id', req.requestId);
    next();
  }
}

/** Paginated results are returned by services as { items, meta } and unwrapped here. */
export interface Paginated<T> {
  items: T[];
  meta: { page: number; pageSize: number; total: number; totalPages: number };
}
export const isPaginated = (v: unknown): v is Paginated<unknown> =>
  !!v && typeof v === 'object' && Array.isArray((v as Paginated<unknown>).items) && !!(v as Paginated<unknown>).meta;

/** Non-paginated data with extra envelope meta (e.g. analytics: generatedAt, filters, includesDemoData). */
export interface WithMeta<T> {
  __withMeta: true;
  data: T;
  meta: Record<string, unknown>;
}
export const withMeta = <T>(data: T, meta: Record<string, unknown>): WithMeta<T> => ({ __withMeta: true, data, meta });
const isWithMeta = (v: unknown): v is WithMeta<unknown> => !!v && typeof v === 'object' && (v as WithMeta<unknown>).__withMeta === true;

/** Wraps every successful response in the envelope { success, data, meta?, requestId } (api-design §2.1). */
@Injectable()
export class EnvelopeInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = context.switchToHttp().getRequest<RequestWithId>();
    return next.handle().pipe(
      map((data) => {
        if (isPaginated(data)) return { success: true, data: data.items, meta: data.meta, requestId: req.requestId };
        if (isWithMeta(data)) return { success: true, data: data.data, meta: data.meta, requestId: req.requestId };
        return { success: true, data: data ?? null, requestId: req.requestId };
      }),
    );
  }
}

/** Single place that turns any thrown error into the error envelope. Internal details are never leaked. */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('Exceptions');

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    const req = ctx.getRequest<RequestWithId>();
    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let body: { code: string; message: string; details?: unknown } = {
      code: 'INTERNAL_ERROR',
      message: 'Something went wrong. Try again, and quote the request id if it keeps happening.',
    };

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const r = exception.getResponse() as Record<string, unknown> | string;
      if (typeof r === 'object' && typeof r.code === 'string') {
        body = { code: r.code, message: String(r.message), details: r.details };
      } else if (status === HttpStatus.BAD_REQUEST && typeof r === 'object' && Array.isArray(r.message)) {
        body = {
          code: 'VALIDATION_ERROR',
          message: 'Some fields are invalid.',
          details: (r.message as string[]).map((m) => ({ field: m.split(' ')[0], issue: m })),
        };
      } else {
        const code = defaultCode(status);
        const message = code === 'RATE_LIMITED' ? 'Too many requests. Wait a minute and try again.' : typeof r === 'string' ? r : String(r.message ?? exception.message);
        body = { code, message };
      }
    } else if (exception instanceof QueryFailedError) {
      const pg = (exception as QueryFailedError & { driverError?: { code?: string; constraint?: string } }).driverError;
      if (pg?.code === '23505') {
        status = HttpStatus.CONFLICT;
        body = { code: 'ALREADY_EXISTS', message: 'This already exists.', details: [{ issue: pg.constraint ?? 'unique' }] };
      } else if (pg?.code === '23514' || pg?.code === '23503') {
        status = HttpStatus.UNPROCESSABLE_ENTITY;
        body = { code: 'CONSTRAINT_VIOLATION', message: 'The change breaks a data rule.', details: [{ issue: pg.constraint ?? pg.code }] };
      }
    }
    if (status >= 500) this.logger.error({ requestId: req.requestId, err: (exception as Error)?.stack ?? exception });
    res.status(status).json({ success: false, error: body, requestId: req.requestId });
  }
}

function defaultCode(status: number): string {
  switch (status) {
    case 401:
      return 'AUTH_UNAUTHENTICATED';
    case 403:
      return 'AUTH_FORBIDDEN';
    case 404:
      return 'NOT_FOUND';
    case 409:
      return 'CONFLICT';
    case 429:
      return 'RATE_LIMITED';
    default:
      return status >= 500 ? 'INTERNAL_ERROR' : 'BAD_REQUEST';
  }
}
