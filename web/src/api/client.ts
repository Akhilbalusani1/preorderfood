import type { ApiErrorBody, ErrorCode } from '@pof/shared';

export class ApiError extends Error {
  constructor(
    readonly code: ErrorCode | 'OFFLINE' | 'TIMEOUT',
    message: string,
    readonly fields: Record<string, string> = {},
    readonly status = 0,
  ) {
    super(message);
  }
}

interface Options {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: unknown;
  headers?: Record<string, string>;
}

/** The only place the interface talks to the network. Every failure becomes an ApiError with a readable message. */
export async function request<T>(path: string, { method = 'GET', body, headers }: Options = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api/v1${path}`, {
      method,
      headers: { ...(body === undefined ? {} : { 'Content-Type': body instanceof Blob ? body.type : 'application/json' }), ...headers },
      body: body === undefined || body instanceof Blob ? body : JSON.stringify(body),
      // A photo may need longer on a slow connection.
      signal: AbortSignal.timeout(body instanceof Blob ? 60_000 : 15_000),
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'TimeoutError')
      throw new ApiError('TIMEOUT', 'This is taking too long. Check your connection and try again.');
    throw new ApiError(
      'OFFLINE',
      navigator.onLine ? 'We could not reach the server. Try again in a moment.' : 'You are offline. Reconnect and try again.',
    );
  }
  if (response.status === 204) return undefined as T;
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const failure = (payload as ApiErrorBody | null)?.error;
    if (failure) throw new ApiError(failure.code, failure.message, failure.fields, response.status);
    throw new ApiError('UNAVAILABLE', 'The service is briefly unavailable. Try again in a moment.', {}, response.status);
  }
  return payload as T;
}

export const messageOf = (error: unknown) => (error instanceof ApiError ? error.message : 'Something went wrong. Try again.');
export const fieldsOf = (error: unknown) => (error instanceof ApiError ? error.fields : {});
export const isCode = (error: unknown, ...codes: string[]) => error instanceof ApiError && codes.includes(error.code);
