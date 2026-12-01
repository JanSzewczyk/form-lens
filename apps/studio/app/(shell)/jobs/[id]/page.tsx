import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { ExtractionStatusView } from "~/features/extractions/components/extraction-status-view";
import { cancelExtraction } from "~/features/extractions/server/actions/cancel-extraction.action";
import { getExtraction } from "~/features/extractions/server/services/extraction.service";
import { createLogger } from "~/lib/logger";

const log = createLogger({ module: "jobs-detail-page" });

/** The status comes from the API at request time; the build must not need the API. */
export const dynamic = "force-dynamic";

/** The first render comes from the server, so a reload or a shared address shows the current status at once (AC27). */
async function loadData(id: string) {
  const [error, extraction] = await getExtraction(id);

  /** The API answers 404 for an unknown id and for one whose result expired, and 422 for an id it cannot read. */
  if (error?.isNotFound || error?.isValidation) {
    notFound();
  }
  if (error) {
    log
      .withError(error)
      .withMetadata({ ...error.logContext, extractionId: id })
      .error("Failed to load the job");
    throw new Error("Failed to load the job", { cause: error });
  }
  return { extraction };
}

export async function generateMetadata({ params }: PageProps<"/jobs/[id]">): Promise<Metadata> {
  const { id } = await params;
  const [, extraction] = await getExtraction(id);

  return { title: extraction ? `Job ${extraction.template_name}` : "Job" };
}

export default async function JobPage({ params }: PageProps<"/jobs/[id]">) {
  const { id } = await params;
  const { extraction } = await loadData(id);

  return <ExtractionStatusView initial={extraction} onCancelAction={cancelExtraction} />;
}
