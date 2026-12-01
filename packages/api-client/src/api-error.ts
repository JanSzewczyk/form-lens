import { ProblemDetail } from "./generated/model/problem-detail.zod";

/** How a call failed. `code` says what the failure means; this says where it happened. */
export const ApiFailure = {
  HTTP: "http",
  TIMEOUT: "timeout",
  ABORTED: "aborted",
  NETWORK: "network",
  CONTRACT: "contract",
  REFUSED: "refused"
} as const;
export type ApiFailure = (typeof ApiFailure)[keyof typeof ApiFailure];

export const ApiErrorCode = {
  VALIDATION: "validation",
  PERMISSION_DENIED: "permission-denied",
  NOT_FOUND: "not-found",
  CONFLICT: "conflict",
  RATE_LIMITED: "rate-limited",
  UNAVAILABLE: "unavailable",
  TIMEOUT: "timeout",
  CANCELLED: "cancelled",
  DATA_CORRUPTION: "data-corruption",
  EXTERNAL_API: "external-api"
} as const;
export type ApiErrorCode = (typeof ApiErrorCode)[keyof typeof ApiErrorCode];

/** What is safe to log of an `ApiError`: never the problem's `detail`, which may repeat user input. */
export type ApiErrorLogContext = {
  errorCode: ApiErrorCode;
  failure: ApiFailure;
  isRetryable: boolean;
  problemType: string | undefined;
  requestId: string | undefined;
  statusCode: number | undefined;
};

type ApiErrorDetails = {
  failure: ApiFailure;
  status?: number;
  requestId?: string;
  problem?: ProblemDetail;
  retryAfterMs?: number;
  cause?: unknown;
};

/** A failed call to the FormLens API. `message` is fixed text, never the API's `detail`, which may repeat user input. */
export class ApiError extends Error {
  readonly code: ApiErrorCode;
  readonly failure: ApiFailure;
  readonly isRetryable: boolean;
  readonly status: number | undefined;
  readonly requestId: string | undefined;
  readonly retryAfterMs: number | undefined;
  readonly problemType: string | undefined;
  readonly #problem: ProblemDetail | undefined;

  constructor(code: ApiErrorCode, message: string, isRetryable: boolean, details: ApiErrorDetails) {
    super(message, { cause: details.cause });
    this.name = "ApiError";
    this.code = code;
    this.isRetryable = isRetryable;
    this.failure = details.failure;
    this.status = details.status;
    this.requestId = details.requestId;
    this.retryAfterMs = details.retryAfterMs;
    this.problemType = details.problem?.type;
    this.#problem = details.problem;
  }

  /** The API's Problem Details; kept off the own properties so a logged error does not carry `detail`. */
  get problem(): ProblemDetail | undefined {
    return this.#problem;
  }

  get isNotFound(): boolean {
    return this.code === ApiErrorCode.NOT_FOUND;
  }

  get isConflict(): boolean {
    return this.code === ApiErrorCode.CONFLICT;
  }

  get isValidation(): boolean {
    return this.code === ApiErrorCode.VALIDATION;
  }

  /** The fields to pass to a logger's metadata next to the caller's own ids. */
  get logContext(): ApiErrorLogContext {
    return {
      errorCode: this.code,
      failure: this.failure,
      isRetryable: this.isRetryable,
      problemType: this.problemType,
      requestId: this.requestId,
      statusCode: this.status
    };
  }
}

function retryAfterMsOf(headers: Headers): number | undefined {
  const value = headers.get("retry-after")?.trim() ?? "";
  if (/^\d+$/.test(value)) {
    const seconds = Number.parseInt(value, 10);
    return Number.isSafeInteger(seconds) && seconds > 0 ? seconds * 1000 : undefined;
  }
  const at = Date.parse(value);
  return Number.isNaN(at) || at <= Date.now() ? undefined : at - Date.now();
}

function meaningOf(status: number): { code: ApiErrorCode; isRetryable: boolean } {
  switch (status) {
    case 400:
    case 413:
    case 415:
    case 422:
      return { code: ApiErrorCode.VALIDATION, isRetryable: false };
    case 401:
    case 403:
      return { code: ApiErrorCode.PERMISSION_DENIED, isRetryable: false };
    case 404:
      return { code: ApiErrorCode.NOT_FOUND, isRetryable: false };
    case 409:
      return { code: ApiErrorCode.CONFLICT, isRetryable: false };
    case 429:
      return { code: ApiErrorCode.RATE_LIMITED, isRetryable: true };
    case 502:
    case 503:
      return { code: ApiErrorCode.UNAVAILABLE, isRetryable: true };
    case 504:
      return { code: ApiErrorCode.TIMEOUT, isRetryable: true };
    default:
      return { code: ApiErrorCode.EXTERNAL_API, isRetryable: status >= 500 };
  }
}

export function apiErrorFromResponse(path: string, status: number, headers: Headers, body: unknown): ApiError {
  const parsed = ProblemDetail.safeParse(body);
  const problem = parsed.success ? parsed.data : undefined;
  const { code, isRetryable } = meaningOf(status);
  return new ApiError(code, `The FormLens API answered ${path} with ${status}.`, isRetryable, {
    failure: ApiFailure.HTTP,
    problem,
    requestId: headers.get("x-request-id") ?? problem?.request_id ?? undefined,
    retryAfterMs: retryAfterMsOf(headers),
    status
  });
}

/** Maps what `fetch` threw. Anything else is a bug and is thrown again. */
export function apiErrorFromThrown(path: string, error: unknown): ApiError {
  if (error instanceof DOMException && error.name === "TimeoutError") {
    return new ApiError(ApiErrorCode.TIMEOUT, `The FormLens API did not answer ${path} in time.`, true, {
      cause: error,
      failure: ApiFailure.TIMEOUT
    });
  }
  if (error instanceof DOMException && error.name === "AbortError") {
    return new ApiError(ApiErrorCode.CANCELLED, `The call to ${path} was cancelled.`, false, {
      cause: error,
      failure: ApiFailure.ABORTED
    });
  }
  // Node's fetch (undici) rejects with `TypeError: fetch failed` when no answer arrives.
  if (error instanceof TypeError) {
    return new ApiError(ApiErrorCode.UNAVAILABLE, `The FormLens API does not answer ${path}.`, true, {
      cause: error,
      failure: ApiFailure.NETWORK
    });
  }
  throw error;
}
