import type { ApiError } from "@form-lens/api-client";
import type { ExtractionResponse } from "@form-lens/api-client/schemas/extraction-response";
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Button,
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle
} from "@szum-tech/design-system";
import { FileTextIcon, SearchXIcon } from "lucide-react";
import Link from "next/link";

import { type JobListParams, jobListHref } from "~/features/extractions/utils/job-list-params";

import { JobFilters } from "./job-filters";
import { JobListFocus } from "./job-list-focus";
import { JobPager } from "./job-pager";
import { JobTable } from "./job-table";

type JobListProps = {
  result: [ApiError, null] | [null, { items: Array<ExtractionResponse>; total: number }];
  params: JobListParams;
  /** The forms offered by the filter. */
  forms: Array<{ id: string; name: string }>;
};

/** The jobs list in all its states. The text of an API error is never shown. */
export function JobList({ result, params, forms }: JobListProps) {
  const [error, data] = result;
  const filters = <JobFilters forms={forms} params={params} />;

  if (error) {
    return (
      <JobListFocus>
        {filters}
        <Alert role="alert" variant="destructive">
          <AlertTitle>The jobs could not be loaded</AlertTitle>
          <AlertDescription>
            The FormLens API is not available. Try again in a moment.
            <Button asChild size="sm" variant="outline">
              {/* A full load, so the list is always asked for again. */}
              <a href={jobListHref(params, {})}>Retry</a>
            </Button>
          </AlertDescription>
        </Alert>
      </JobListFocus>
    );
  }

  const { items, total } = data;
  const isFiltered = params.status.length > 0 || params.templateId !== null;

  if (items.length === 0 && total > 0) {
    return (
      <JobListFocus>
        {filters}
        <Empty className="border">
          <EmptyHeader>
            <EmptyTitle className="text-heading-h3!">There are no jobs on this page</EmptyTitle>
          </EmptyHeader>
          <EmptyContent>
            <Button asChild variant="outline">
              <Link href={jobListHref(params, { page: 1 })}>Back to the first page</Link>
            </Button>
          </EmptyContent>
        </Empty>
      </JobListFocus>
    );
  }

  if (total === 0 && isFiltered) {
    return (
      <JobListFocus>
        {filters}
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <SearchXIcon aria-hidden />
            </EmptyMedia>
            <EmptyTitle className="text-heading-h3!">No jobs match the filters</EmptyTitle>
            <EmptyDescription className="text-mute">Choose other statuses or another form.</EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button asChild variant="outline">
              <Link href={jobListHref(params, { status: [], templateId: null })}>Show all jobs</Link>
            </Button>
          </EmptyContent>
        </Empty>
      </JobListFocus>
    );
  }

  if (total === 0) {
    return (
      <JobListFocus>
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <FileTextIcon aria-hidden />
            </EmptyMedia>
            <EmptyTitle className="text-heading-h3!">No jobs yet</EmptyTitle>
            <EmptyDescription className="text-mute">A job appears here when you upload a document.</EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button asChild>
              <Link href="/documents/new">Upload a document</Link>
            </Button>
          </EmptyContent>
        </Empty>
      </JobListFocus>
    );
  }

  return (
    <JobListFocus>
      {filters}
      <JobTable jobs={items} params={params} />
      <JobPager params={params} total={total} />
    </JobListFocus>
  );
}
