import { Button } from "@szum-tech/design-system";
import Link from "next/link";

import { JOB_PAGE_SIZE, type JobListParams, jobListHref } from "~/features/extractions/utils/job-list-params";

type JobPagerProps = {
  params: JobListParams;
  /** Jobs across all pages that match the filters. */
  total: number;
};

export function JobPager({ params, total }: JobPagerProps) {
  const { page } = params;
  const pageCount = Math.max(1, Math.ceil(total / JOB_PAGE_SIZE));

  return (
    <nav aria-label="Pages" className="flex flex-wrap items-center justify-center gap-4">
      {page > 1 ? (
        <Button asChild size="sm" variant="outline">
          <Link href={jobListHref(params, { page: page - 1 })} rel="prev">
            Previous
          </Link>
        </Button>
      ) : (
        <Button disabled size="sm" type="button" variant="outline">
          Previous
        </Button>
      )}
      <span className="text-mute">
        Page {page} of {pageCount} · {total === 1 ? "1 job" : `${total} jobs`}
      </span>
      {page < pageCount ? (
        <Button asChild size="sm" variant="outline">
          <Link href={jobListHref(params, { page: page + 1 })} rel="next">
            Next
          </Link>
        </Button>
      ) : (
        <Button disabled size="sm" type="button" variant="outline">
          Next
        </Button>
      )}
    </nav>
  );
}
