import type { Metadata } from "next";
import { JobList } from "~/features/extractions/components/job-list";
import { JobListRefresher } from "~/features/extractions/components/job-list-refresher";
import { listExtractions } from "~/features/extractions/server/services/extraction.service";
import { jobListHref, parseJobListParams } from "~/features/extractions/utils/job-list-params";
import { getFormOption, listFormOptions } from "~/features/templates/server/services/template.service";
import { createLogger } from "~/lib/logger";

const log = createLogger({ module: "jobs-list-page" });

export const metadata: Metadata = {
  title: "Jobs"
};

/** The list comes from the API at request time; the build must not need the API. */
export const dynamic = "force-dynamic";

/**
 * The forms offered by the filter and the form to filter by. The options are only the first forms of the API, so a
 * chosen one that is not among them is looked up: a form that does not exist is ignored, and one that cannot be checked
 * stays the filter, marked as unverified, so that a failed refresh does not show all jobs.
 */
async function loadFormFilter(templateId: string | null) {
  const [optionsError, options] = await listFormOptions();
  if (optionsError) {
    log.withError(optionsError).withMetadata(optionsError.logContext).warn("Failed to load the form options");
    return { forms: [], isUnverified: templateId !== null, templateId };
  }
  if (templateId === null || options.some(({ id }) => id === templateId)) {
    return { forms: options, isUnverified: false, templateId };
  }

  const [error, form] = await getFormOption(templateId);
  if (error?.isNotFound) {
    return { forms: options, isUnverified: false, templateId: null };
  }
  if (error) {
    log
      .withError(error)
      .withMetadata({ ...error.logContext, templateId })
      .warn("Failed to load the selected form");
    return { forms: options, isUnverified: true, templateId };
  }
  /** First, where "Selected form" stands when the lookup fails. */
  return { forms: [form, ...options], isUnverified: false, templateId };
}

/** A down or failing API is a state of the list, not an error page: the page still renders. */
async function loadData(searchParams: PageProps<"/jobs">["searchParams"]) {
  const requested = parseJobListParams(await searchParams);
  const formFilterRequest = loadFormFilter(requested.templateId);

  /** Only a filtered list waits for the forms: they say which form to ask for. */
  const params =
    requested.templateId === null ? requested : { ...requested, templateId: (await formFilterRequest).templateId };

  const [{ forms, isUnverified }, result] = await Promise.all([formFilterRequest, listExtractions(params)]);
  const [jobsError, jobPage] = result;
  if (jobsError) {
    log
      .withError(jobsError)
      .withMetadata({ ...jobsError.logContext, page: params.page })
      .warn("Failed to load the jobs");
  }

  return {
    forms,
    isFilterUnverified: isUnverified,
    isLoadFailed: jobsError !== null,
    params,
    /** Only what the refresher compares: the whole job would be sent to the browser. */
    refreshedJobs: jobsError ? [] : jobPage.items.map(({ id, filename, status }) => ({ filename, id, status })),
    result,
    /** From the URL alone: what `params` makes of the form depends on what the API answers. */
    viewKey: jobListHref(requested, {})
  };
}

export default async function JobsPage({ searchParams }: PageProps<"/jobs">) {
  const { forms, isFilterUnverified, isLoadFailed, params, refreshedJobs, result, viewKey } =
    await loadData(searchParams);

  return (
    <>
      <div className="flex flex-col gap-2">
        <h1 className="text-heading-h1">Jobs</h1>
        <p className="text-mute">Documents sent for extraction and how far each one has got.</p>
      </div>
      <JobList forms={forms} params={params} result={result} />
      {/* Outside the list and always rendered, so it stays mounted and the last change is still announced. */}
      <JobListRefresher
        isFilterUnverified={isFilterUnverified}
        isLoadFailed={isLoadFailed}
        jobs={refreshedJobs}
        viewKey={viewKey}
      />
    </>
  );
}
