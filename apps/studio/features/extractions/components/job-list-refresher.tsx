"use client";

import type { ExtractionStatus } from "@form-lens/api-client/schemas/extraction-status";

import { useJobListAnnouncements, useJobListRefresh } from "~/features/extractions/hooks/use-job-list-refresh";

type JobListRefresherProps = {
  jobs: Array<{ id: string; filename: string | null; status: ExtractionStatus }>;
  /** Stands for the page, sort and filters of the list; jobs of different views are not compared. */
  viewKey: string;
  /** The list could not be loaded, so an empty `jobs` says nothing about the jobs. */
  isLoadFailed: boolean;
  /** The form filter could not be checked, so `jobs` may be those of a form that does not exist. */
  isFilterUnverified: boolean;
};

/**
 * Keeps the jobs of the page up to date and announces each status change once. Render it at a place that stays mounted
 * in every state of the list, so the last change is still announced after the refreshing stops. The live region is not
 * atomic, so only the added announcement is read and the earlier ones are not repeated.
 */
export function JobListRefresher({ jobs, viewKey, isLoadFailed, isFilterUnverified }: JobListRefresherProps) {
  useJobListRefresh({ isFilterUnverified, isLoadFailed, jobs });
  const announcements = useJobListAnnouncements({ isLoadFailed, jobs, viewKey });

  return (
    <div aria-atomic="false" className="sr-only" role="status">
      {announcements.map(({ key, text }) => (
        <p key={key}>{text}</p>
      ))}
    </div>
  );
}
