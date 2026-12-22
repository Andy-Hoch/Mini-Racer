import type { ApiErrorCode } from "@mini-racer/protocol";

const STATUS: Record<ApiErrorCode, number> = { unauthorized: 401, version: 409, run_void: 410, invalid: 400, conflict: 409, busy: 503, rate: 429, server: 500 };

/** An error the player gets to read. */
export class AppError extends Error {
  readonly status: number;
  constructor(
    readonly code: ApiErrorCode,
    message: string,
  ) {
    super(message);
    this.status = STATUS[code];
  }
}
