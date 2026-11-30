/**
 * The mutator Orval wraps around every generated call (see orval.config.ts).
 *
 * It returns `{ data, status, headers }` for every status, including errors: the generated types
 * are a union over the statuses the API documents, so a caller narrows on `status` and an error
 * body is typed as Problem Details instead of being thrown. A success body is checked against the
 * Zod schema Orval passes as `schema`; one that breaks the contract throws `ApiResponseValidationError`.
 */
import "server-only";

import type { core, ZodType } from "zod";

/** Where the API listens when `FORMLENS_API_URL` is not set; the Studio uses the same default. */
export const DEFAULT_API_URL = "http://localhost:8000";

export interface CustomFetchOptions extends RequestInit {
  /** The schema of the documented success body, passed by the generated call. */
  schema?: ZodType;
}

/** A success response whose body does not match the OpenAPI contract. */
export class ApiResponseValidationError extends Error {
  readonly issues: core.$ZodIssue[];
  /** The request path without its query, which may hold user input. */
  readonly path: string;
  readonly status: number;

  constructor(path: string, status: number, issues: core.$ZodIssue[]) {
    super(`The FormLens API answered ${path} (${status}) with a body that does not match its contract.`);
    this.name = "ApiResponseValidationError";
    this.issues = issues;
    this.path = path;
    this.status = status;
  }
}

function resolveUrl(path: string): string {
  // A path such as `//host` or `https://host` would replace the configured host: never send those.
  if (!path.startsWith("/") || path.startsWith("//") || path.includes("\\")) {
    throw new Error("Refusing to send a request outside the configured FormLens API origin.");
  }
  const baseUrl = process.env.FORMLENS_API_URL || DEFAULT_API_URL;
  return `${new URL(baseUrl).origin}${path}`;
}

async function readBody(response: Response): Promise<unknown> {
  if ([204, 205, 304].includes(response.status)) {
    return undefined;
  }
  const text = await response.text();
  if (!text) {
    return undefined;
  }
  const contentType = response.headers.get("content-type") ?? "";
  return contentType.includes("json") ? JSON.parse(text) : text;
}

export async function customFetch<T>(path: string, options: CustomFetchOptions): Promise<T> {
  const { schema, ...init } = options;
  const response = await fetch(resolveUrl(path), init);
  let data = await readBody(response);

  if (schema && response.ok) {
    const parsed = schema.safeParse(data);
    if (!parsed.success) {
      throw new ApiResponseValidationError(path.replace(/\?.*$/, ""), response.status, parsed.error.issues);
    }
    data = parsed.data;
  }

  return { data, headers: response.headers, status: response.status } as T;
}
