"use client";

import { Button } from "@szum-tech/design-system";
import Link from "next/link";
import * as React from "react";

import { JOB_PAGE_SIZE, type JobListParams, jobListHref } from "~/features/extractions/utils/job-list-params";

type JobPagerProps = {
  params: JobListParams;
  /** Jobs across all pages that match the filters. */
  total: number;
};

export function JobPager({ params, total }: JobPagerProps) {
  const { page } = params;
  const pageCount = Math.max(1, Math.ceil(total / JOB_PAGE_SIZE));
  const position = React.useRef<HTMLSpanElement>(null);
  /**
   * The pager link that has the focus. React sends no `blur` for a link it removes itself, so a removed link stays here.
   * Not a `ref` on the link: `Button asChild` drops the ref of its child.
   */
  const focusedLink = React.useRef<HTMLAnchorElement>(null);

  function rememberLink(event: React.FocusEvent<HTMLAnchorElement>) {
    focusedLink.current = event.currentTarget;
  }

  function forgetLink() {
    focusedLink.current = null;
  }

  /**
   * At the first or last page the focused link becomes a disabled button and the focus would drop to `body`, so it moves
   * to the position instead. Without scrolling: the navigation decides where the page is scrolled to.
   */
  React.useLayoutEffect(() => {
    const link = focusedLink.current;
    if (link === null || link.isConnected) {
      return;
    }
    focusedLink.current = null;
    if (document.activeElement === document.body) {
      position.current?.focus({ preventScroll: true });
    }
  });

  return (
    <nav aria-label="Pages" className="flex flex-wrap items-center justify-center gap-4">
      {page > 1 ? (
        <Button asChild size="sm" variant="outline">
          <Link href={jobListHref(params, { page: page - 1 })} onBlur={forgetLink} onFocus={rememberLink} rel="prev">
            Previous
          </Link>
        </Button>
      ) : (
        <Button disabled size="sm" type="button" variant="outline">
          Previous
        </Button>
      )}
      <span
        className="text-mute focus-visible:ring-ring rounded-sm focus-visible:ring-2 focus-visible:outline-none"
        ref={position}
        tabIndex={-1}
      >
        Page {page} of {pageCount} · {total === 1 ? "1 job" : `${total} jobs`}
      </span>
      {page < pageCount ? (
        <Button asChild size="sm" variant="outline">
          <Link href={jobListHref(params, { page: page + 1 })} onBlur={forgetLink} onFocus={rememberLink} rel="next">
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
