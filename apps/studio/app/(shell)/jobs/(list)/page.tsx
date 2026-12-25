import type { Metadata } from "next";
import { JobList } from "~/features/extractions/components/job-list";
import { JobListRefresher } from "~/features/extractions/components/job-list-refresher";
import { listExtractions } from "~/features/extractions/server/services/extraction.service";
import { jobListHref, parseJobListParams } from "~/features/extractions/utils/job-list-params";
import { listFormOptions } from "~/features/templates/server/services/template.service";
import { createLogger } from "~/lib/logger";

const log = createLogger({ module: "jobs-list-page" });

export const metadata: Metadata = {
  title: "Jobs"
};

/** The list comes from the API at request time; the build must not need the API. */
export const dynamic = "force-dynamic";

/** A down or failing API is a state of the list, not an error page: the page still renders. */
async function loadData(searchParams: PageProps<"/jobs">["searchParams"]) {
  const requested = parseJobListParams(await searchParams);
  const formOptionsRequest = listFormOptions();

  let params = requested;
  if (requested.templateId !== null) {
    /** A form that is not among the options is ignored; without the options there is nothing to check it against. */
    const [error, options] = await formOptionsRequest;
    if (!error && !options.some(({ id }) => id === requested.templateId)) {
      params = { ...requested, templateId: null };
    }
  }

  const [[formsError, forms], result] = await Promise.all([formOptionsRequest, listExtractions(params)]);

  if (formsError) {
    log.withError(formsError).withMetadata(formsError.logContext).warn("Failed to load the form options");
  }
  const [jobsError, jobPage] = result;
  if (jobsError) {
    log
      .withError(jobsError)
      .withMetadata({ ...jobsError.logContext, page: params.page })
      .warn("Failed to load the jobs");
  }

  return {
    forms: formsError ? [] : forms,
    isLoadFailed: jobsError !== null,
    params,
    /** Only what the refresher compares: the whole job would be sent to the browser. */
    refreshedJobs: jobsError ? [] : jobPage.items.map(({ id, filename, status }) => ({ filename, id, status })),
    result,
    /** From the URL alone: `params` drops an unknown form only when the form options could be loaded. */
    viewKey: jobListHref(requested, {})
  };
}

export default async function JobsPage({ searchParams }: PageProps<"/jobs">) {
  const { forms, isLoadFailed, params, refreshedJobs, result, viewKey } = await loadData(searchParams);

  return (
    <>
      <div className="flex flex-col gap-2">
        <h1 className="text-heading-h1">Jobs</h1>
        <p className="text-mute">Documents sent for extraction and how far each one has got.</p>
      </div>
      <JobList forms={forms} params={params} result={result} />
      {/* Outside the list and always rendered, so it stays mounted and the last change is still announced. */}
      <JobListRefresher isLoadFailed={isLoadFailed} jobs={refreshedJobs} viewKey={viewKey} />
    </>
  );
}
