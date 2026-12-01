/**
 * The mutator Orval wraps around every generated call (see orval.config.ts). With `inferred: true` each operation
 * returns what this function returns: `[ApiError, null]` or `[null, data]`, where `data` is the body of the documented
 * 2xx answer, checked against its Zod schema.
 */
import "server-only";

import type { ZodType } from "zod";

import { ApiError, ApiErrorCode, ApiFailure, apiErrorFromResponse, apiErrorFromThrown } from "./api-error";

/** Where the API listens when `FORMLENS_API_URL` is not set; the Studio uses the same default. */
export const DEFAULT_API_URL = "http://localhost:8000";

/** Longest a call may take unless it sets `timeoutMs`. */
export const DEFAULT_TIMEOUT_MS = 10_000;

export interface CustomFetchOptions extends RequestInit {
  /** The schema of the documented success body, passed by the generated call. */
  schema?: ZodType;
  /** The deadline of this call; a caller's `signal` is combined with it, never replaces it. */
  timeoutMs?: number;
}

/** `[error, null]` or `[null, data]`. */
export type ApiResult<T> = [ApiError, null] | [null, T];

function pathWithoutQuery(path: string): string {
  return path.replace(/[?#].*$/, "");
}

/**
 * `undefined` when `FORMLENS_API_URL` is not a URL, or when the path would leave the configured origin or reach
 * another endpoint.
 */
function resolveUrl(path: string): string | undefined {
  const base = process.env.FORMLENS_API_URL || DEFAULT_API_URL;
  // A value such as `api.internal:8000` parses as a URL with the scheme `api.internal:` and the origin "null".
  const origin = URL.canParse(base) ? new URL(base).origin : "null";
  if (origin === "null" || !path.startsWith("/") || path.startsWith("//") || path.includes("\\")) {
    return undefined;
  }
  const url = new URL(path, origin);
  // A dot segment (`..`, `%2e%2e`) in a path parameter is resolved by URL and would reach another endpoint.
  return url.pathname === pathWithoutQuery(path) ? url.href : undefined;
}

/** Next.js ignores both `cache: "no-store"` and `next.revalidate` when a fetch sets them together. */
function setsCaching(init: RequestInit): boolean {
  if (init.cache !== undefined) {
    return true;
  }
  const next: unknown = "next" in init ? init.next : undefined;
  return typeof next === "object" && next !== null && "revalidate" in next;
}

function withDefaults(init: RequestInit, timeoutMs: number): RequestInit {
  const deadline = AbortSignal.timeout(timeoutMs);
  return {
    redirect: "manual",
    ...init,
    ...(setsCaching(init) ? {} : { cache: "no-store" }),
    signal: init.signal ? AbortSignal.any([init.signal, deadline]) : deadline
  };
}

async function readBody(response: Response): Promise<unknown> {
  if ([204, 205, 304].includes(response.status)) {
    return undefined;
  }
  const text = await response.text();
  if (!text) {
    return undefined;
  }
  if (!(response.headers.get("content-type") ?? "").includes("json")) {
    return text;
  }
  try {
    return JSON.parse(text);
  } catch {
    // A proxy page labelled JSON: kept as text, so an error status stays an HTTP error and a 2xx fails the schema.
    return text;
  }
}

/** `T` is the type of the documented success body, set by the generated operation. */
export async function customFetch<T>(path: string, options: CustomFetchOptions): Promise<ApiResult<T>> {
  const { schema, timeoutMs = DEFAULT_TIMEOUT_MS, ...init } = options;
  const loggedPath = pathWithoutQuery(path);
  const url = resolveUrl(path);
  if (!url) {
    return [
      new ApiError(ApiErrorCode.VALIDATION, "Refusing to send a request outside a valid, configured API origin.", false, {
        failure: ApiFailure.REFUSED
      }),
      null
    ];
  }

  let response: Response;
  let body: unknown;
  try {
    response = await fetch(url, withDefaults(init, timeoutMs));
    body = await readBody(response);
  } catch (error) {
    return [apiErrorFromThrown(loggedPath, error), null];
  }

  if (!response.ok) {
    return [apiErrorFromResponse(loggedPath, response.status, response.headers, body), null];
  }
  if (!schema) {
    return [null, body as T];
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return [
      new ApiError(ApiErrorCode.DATA_CORRUPTION, `The FormLens API answered ${loggedPath} with a body that breaks its contract.`, false, {
        cause: parsed.error,
        failure: ApiFailure.CONTRACT,
        requestId: response.headers.get("x-request-id") ?? undefined,
        status: response.status
      }),
      null
    ];
  }
  return [null, parsed.data as T];
}
