"use server";

import { ApiFailure } from "@form-lens/api-client";
import { createExtraction } from "@form-lens/api-client/client/extractions";
import { redirect } from "next/navigation";
import { z } from "zod";

import { maxUploadMb } from "~/data/env/server";
import {
  mapExtractionFailure,
  mapFormGone,
  mapInvalidFile
} from "~/features/extractions/server/actions/map-extraction-failure";
import type { SubmitFailure } from "~/features/extractions/types/extraction-action-result";
import { checkFile } from "~/features/extractions/utils/accepted-file";
import { createLogger } from "~/lib/logger";

const log = createLogger({ module: "extractions-actions" });

/** The file crosses the network twice (browser to Studio, Studio to API), so the API gets longer than a plain call. */
const REQUEST_TIMEOUT_MS = 60_000;

const submitInputSchema = z.object({
  file: z.instanceof(File, { message: "Choose a file to analyse." }),
  templateId: z.uuid()
});

type Submitted = { extractionId: string } | { failure: SubmitFailure };

/** Sends the document to the API. It never throws, so the `redirect` that follows stays outside any `try`. */
async function sendDocument(templateId: string, file: File): Promise<Submitted> {
  const [error, extraction] = await createExtraction(
    { file, template_id: templateId },
    { timeoutMs: REQUEST_TIMEOUT_MS }
  );
  if (!error) {
    return { extractionId: extraction.id };
  }
  const metadata = { ...error.logContext, operation: "submitExtraction", templateId };
  if (error.failure === ApiFailure.HTTP) {
    log.withMetadata(metadata).warn("Extraction request refused");
  } else {
    log.withError(error).withMetadata(metadata).error("Extraction request failed");
  }
  return { failure: mapExtractionFailure(error) };
}

/**
 * Queues the chosen file to be read against the template and opens its status page. The file is checked again here,
 * since anyone can post to the action without going through the drop zone.
 */
export async function submitExtraction(
  templateId: string,
  _previous: SubmitFailure | null,
  formData: FormData
): Promise<SubmitFailure> {
  const parsed = submitInputSchema.safeParse({ file: formData.get("file"), templateId });
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return issue?.path[0] === "templateId"
      ? mapFormGone()
      : mapInvalidFile(issue?.message ?? "Choose a file to analyse.");
  }

  const refusal = checkFile(parsed.data.file, maxUploadMb);
  if (refusal !== null) {
    return mapInvalidFile(refusal);
  }

  const submitted = await sendDocument(parsed.data.templateId, parsed.data.file);
  if ("failure" in submitted) {
    return submitted.failure;
  }

  log
    .withMetadata({ extractionId: submitted.extractionId, operation: "submitExtraction", templateId })
    .info("Extraction created");
  redirect(`/jobs/${submitted.extractionId}`);
}
