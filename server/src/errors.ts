import type { ErrorCode } from '@pof/shared';

/** An expected failure whose message is safe to show to the person using the app. */
export class AppError extends Error {
  constructor(
    readonly status: number,
    readonly code: ErrorCode,
    message: string,
    readonly fields?: Record<string, string>,
  ) {
    super(message);
  }
}

export const notFound = (what: string) => new AppError(404, 'NOT_FOUND', `${what} was not found.`);
export const conflict = (code: ErrorCode, message: string) => new AppError(409, code, message);
export const forbidden = () => new AppError(403, 'FORBIDDEN', 'You do not have access to this.');
