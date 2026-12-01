import "server-only";

import { NextResponse } from "next/server";

import { getExtraction } from "~/features/extractions/server/services/extraction.service";
import { createLogger } from "~/lib/logger";

const log = createLogger({ module: "api-extractions-route" });

/** The answer is the extraction's state right now; it must never be prerendered or cached. */
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

/**
 * The status page polls this every 3 s: `200 ExtractionView`, `404 { notFound }` for an unknown or expired extraction,
 * `502 { unreachable }` when the API cannot be asked or answers something unexpected.
 */
export async function GET(_request: Request, context: RouteContext<"/api/extractions/[id]">) {
  const { id } = await context.params;
  const [error, extraction] = await getExtraction(id);

  if (!error) {
    return NextResponse.json(extraction, { headers: NO_STORE });
  }
  if (error.isNotFound || error.isValidation) {
    log.withMetadata({ ...error.logContext, extractionId: id }).warn("Extraction not found");
    return NextResponse.json({ notFound: true }, { headers: NO_STORE, status: 404 });
  }
  log
    .withError(error)
    .withMetadata({ ...error.logContext, extractionId: id })
    .warn("Extraction request failed");
  return NextResponse.json({ unreachable: true }, { headers: NO_STORE, status: 502 });
}
