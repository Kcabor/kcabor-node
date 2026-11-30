/** The decoded "error" object of an error response. */
export interface ApiErrorBody {
  type?: string;
  code?: string;
  message?: string;
  param?: string | null;
  request_id?: string;
  [key: string]: unknown;
}

/** Base class for every error the SDK throws. */
export class KcaborError extends Error {
  readonly type: string | null;
  readonly code: string | null;
  readonly param: string | null;
  readonly requestId: string | null;
  readonly status: number | null;
  readonly error: ApiErrorBody;
  readonly headers: Record<string, string>;

  constructor(
    message: string,
    init: { type?: string | null; code?: string | null; param?: string | null; requestId?: string | null; status?: number | null; error?: ApiErrorBody; headers?: Record<string, string>; cause?: unknown } = {},
  ) {
    super(message);
    this.name = new.target.name;
    this.type = init.type ?? null;
    this.code = init.code ?? null;
    this.param = init.param ?? null;
    this.requestId = init.requestId ?? null;
    this.status = init.status ?? null;
    this.error = init.error ?? {};
    this.headers = init.headers ?? {};
    if (init.cause !== undefined) {
      (this as { cause?: unknown }).cause = init.cause;
    }
  }

  /** Build the right subclass from an error envelope. */
  static fromResponse(status: number, error: ApiErrorBody, headers: Record<string, string> = {}): KcaborError {
    const byType: Record<string, typeof KcaborError> = {
      authentication_error: AuthenticationError,
      permission_error: PermissionError,
      idempotency_error: IdempotencyError,
      billing_error: BillingError,
      rate_limit_error: RateLimitError,
      invalid_request_error: InvalidRequestError,
      api_error: ApiError,
    };
    const ErrorClass =
      (error.type === 'permission_error' && error.code && CONNECT_ACCOUNT_CODES.includes(error.code) ? ConnectAccountError : undefined) ||
      (error.type && byType[error.type]) ||
      (status === 401 ? AuthenticationError
        : status === 403 ? PermissionError
          : status === 402 ? BillingError
            : status === 429 ? RateLimitError
              : status >= 500 ? ApiError
                : InvalidRequestError);

    return new ErrorClass(error.message ?? `Kcabor API error (HTTP ${status})`, {
      type: error.type ?? null,
      code: error.code ?? null,
      param: error.param ?? null,
      requestId: error.request_id ?? headers['x-request-id'] ?? null,
      status,
      error,
      headers,
    });
  }
}

const CONNECT_ACCOUNT_CODES = ['account_not_active', 'account_restricted', 'scope_not_granted', 'platform_not_approved', 'connect_not_enabled'];

/** The key or access token is missing, invalid, revoked or expired (401). */
export class AuthenticationError extends KcaborError {}
/** The key may not do this: scope, IP, approval, suspension or product access (403). */
export class PermissionError extends KcaborError {}
/**
 * Kcabor Connect refusal (403): account_not_active, account_restricted, scope_not_granted, platform_not_approved or
 * connect_not_enabled. It extends PermissionError, so existing catch blocks still work. Read error.code.
 */
export class ConnectAccountError extends PermissionError {}
/** Validation, state conflicts, not found, expired or used quotes. */
export class InvalidRequestError extends KcaborError {}
/** The Idempotency-Key was reused with a different body, or the first request is still running. */
export class IdempotencyError extends KcaborError {}
/** Not enough wallet balance or credit (402). */
export class BillingError extends KcaborError {}
/** Too many requests (429), after the SDK's own retries. */
export class RateLimitError extends KcaborError {
  get retryAfter(): number | null {
    const value = this.headers['retry-after'];
    return value !== undefined && /^\d+$/.test(value) ? Number(value) : null;
  }
}
/** Something went wrong on Kcabor's side (5xx). */
export class ApiError extends KcaborError {}
/** No HTTP response: DNS, TLS, timeout, connection reset. */
export class ApiConnectionError extends KcaborError {}
/** A webhook signature is missing, malformed, too old or does not match. */
export class SignatureVerificationError extends KcaborError {}
