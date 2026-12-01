import "server-only";

import { getReadiness } from "@form-lens/api-client/client/health";
import { env } from "~/data/env/server";
import { type ApiHealth, ApiHealthStatus } from "~/lib/api-health-types";
import { createLogger } from "~/lib/logger";

const log = createLogger({ module: "api-health" });

const HEALTH_TIMEOUT_MS = 3000;

/** The API's host (and port), or `"unknown"` when the configured URL cannot be read. Never the full URL. */
export function readApiHost(): string {
  try {
    return new URL(env.FORMLENS_API_URL).host;
  } catch {
    return "unknown";
  }
}

/** Asks the API's readiness probe. A down, slow or failing API is a result, never an exception. */
export async function checkApiHealth(): Promise<ApiHealth> {
  const host = readApiHost();

  try {
    const [error] = await getReadiness({ timeoutMs: HEALTH_TIMEOUT_MS });
    if (!error) {
      return { host, status: ApiHealthStatus.connected };
    }
    log
      .withError(error)
      .withMetadata({ ...error.logContext, host })
      .warn("API readiness probe failed");
  } catch (error) {
    // The layout renders this check on every page: even a bug in the client must not take the page down.
    log.withError(error).withMetadata({ host }).error("API readiness probe threw");
  }
  return { host, status: ApiHealthStatus.unavailable };
}
