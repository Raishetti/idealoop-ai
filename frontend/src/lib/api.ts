/**
 * API client for the `{ success, data, meta, requestId }` envelope (api-design §2).
 * The access token lives in memory only; the refresh token is an httpOnly cookie handled by the browser.
 * A 401 triggers one silent refresh and a retry.
 */
export interface ApiErrorBody {
  code: string;
  message: string;
  details?: { field: string; issue: string }[];
}

export class ApiError extends Error {
  constructor(public readonly status: number, public readonly body: ApiErrorBody, public readonly requestId?: string) {
    super(body.message);
  }
  get code() {
    return this.body.code;
  }
}

export interface Page<T> {
  items: T[];
  meta: { page: number; pageSize: number; total: number; totalPages: number };
}

let accessToken: string | null = null;
let refreshing: Promise<boolean> | null = null;
let onSessionLost: (() => void) | null = null;

export const session = {
  set(token: string | null) {
    accessToken = token;
  },
  get: () => accessToken,
  onLost(fn: () => void) {
    onSessionLost = fn;
  },
};

async function refresh(): Promise<boolean> {
  if (!refreshing) {
    refreshing = fetch('/api/v1/auth/refresh', { method: 'POST', credentials: 'include' })
      .then(async (r) => {
        if (!r.ok) return false;
        const body = await r.json();
        accessToken = body.data.accessToken;
        return true;
      })
      .catch(() => false)
      .finally(() => setTimeout(() => (refreshing = null), 0));
  }
  return refreshing;
}

export async function tryRestoreSession() {
  return refresh();
}

// In production (Vercel) VITE_API_URL is the absolute Render backend URL.
// In local dev it is empty and the Vite proxy handles /api -> localhost:3000.
const API_BASE = (import.meta.env.VITE_API_URL as string | undefined) ?? '';

type Query = Record<string, string | number | boolean | undefined | null | string[]>;

function url(path: string, query?: Query) {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(query ?? {})) {
    if (v === undefined || v === null || v === '') continue;
    if (Array.isArray(v)) v.forEach((x) => qs.append(k, x));
    else qs.set(k, String(v));
  }
  const s = qs.toString();
  return `${API_BASE}/api/v1${path}${s ? `?${s}` : ''}`;
}

async function raw(method: string, path: string, opts: { body?: unknown; query?: Query } = {}, retried = false): Promise<Response> {
  const res = await fetch(url(path, opts.query), {
    method,
    credentials: 'include',
    headers: { ...(opts.body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}) },
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  if (res.status === 401 && !retried && !path.startsWith('/auth/')) {
    if (await refresh()) return raw(method, path, opts, true);
    accessToken = null;
    onSessionLost?.();
  }
  return res;
}

async function parse<T>(res: Response): Promise<{ data: T; meta?: Record<string, unknown> }> {
  if (res.status === 204) return { data: undefined as T };
  const text = await res.text();
  let body: { success: boolean; data?: T; meta?: Record<string, unknown>; error?: ApiErrorBody; requestId?: string } | null = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    throw new ApiError(res.status, { code: 'BAD_RESPONSE', message: 'The server sent an unexpected response. Try again.' });
  }
  if (!res.ok || !body?.success) {
    throw new ApiError(res.status, body?.error ?? { code: 'HTTP_' + res.status, message: 'Something went wrong. Try again.' }, body?.requestId);
  }
  return { data: body.data as T, meta: body.meta };
}

export const api = {
  async get<T>(path: string, query?: Query): Promise<T> {
    return (await parse<T>(await raw('GET', path, { query }))).data;
  },
  async page<T>(path: string, query?: Query): Promise<Page<T>> {
    const r = await parse<T[]>(await raw('GET', path, { query }));
    return { items: r.data, meta: r.meta as Page<T>['meta'] };
  },
  async withMeta<T>(path: string, query?: Query): Promise<{ data: T; meta: Record<string, unknown> }> {
    const r = await parse<T>(await raw('GET', path, { query }));
    return { data: r.data, meta: r.meta ?? {} };
  },
  async post<T>(path: string, body?: unknown): Promise<T> {
    return (await parse<T>(await raw('POST', path, { body: body ?? {} }))).data;
  },
  async patch<T>(path: string, body: unknown): Promise<T> {
    return (await parse<T>(await raw('PATCH', path, { body }))).data;
  },
  async put<T>(path: string, body: unknown): Promise<T> {
    return (await parse<T>(await raw('PUT', path, { body }))).data;
  },
  async del<T = void>(path: string): Promise<T> {
    return (await parse<T>(await raw('DELETE', path))).data;
  },
  /** Downloads a non-JSON response (CSV export). */
  async download(path: string, query?: Query) {
    const res = await raw('GET', path, { query });
    if (!res.ok) await parse(res);
    const blob = await res.blob();
    const name = /filename="([^"]+)"/.exec(res.headers.get('Content-Disposition') ?? '')?.[1] ?? 'export.csv';
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    URL.revokeObjectURL(a.href);
  },
};

/** Message for forms and toasts; validation errors add the first field problem. */
export function errorText(e: unknown): string {
  if (e instanceof ApiError) {
    const d = e.body.details?.[0];
    return e.body.code === 'VALIDATION_ERROR' && d && !e.message.includes(d.issue) ? `${e.message} (${d.field}: ${d.issue})` : e.message;
  }
  return 'Something went wrong. Try again.';
}
