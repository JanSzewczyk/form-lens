"use client";

import type { ExtractionStatus } from "@form-lens/api-client/schemas/extraction-status";
import * as React from "react";

import { useJobListRefresh } from "~/features/extractions/hooks/use-job-list-refresh";
import { findStatusChanges, type RefreshedJob } from "~/features/extractions/utils/job-list-refresh";
import { BADGE } from "~/features/extractions/utils/status-steps";

type JobListRefresherProps = {
  jobs: Array<{ id: string; filename: string | null; status: ExtractionStatus }>;
};

function describeChange({ filename, status }: RefreshedJob): string {
  return `${filename ? filename : "No file name"}: ${BADGE[status].label}`;
}

/**
 * Keeps the jobs of the page up to date and announces each status change once. Render it at a place that stays mounted
 * in every state of the list, so the last change is still announced after the refreshing stops.
 */
export function JobListRefresher({ jobs }: JobListRefresherProps) {
  useJobListRefresh(jobs);

  const [seen, setSeen] = React.useState({ announcement: "", count: 0, jobs });

  if (seen.jobs !== jobs) {
    const changes = findStatusChanges(seen.jobs, jobs);
    setSeen(
      changes.length > 0
        ? { announcement: changes.map(describeChange).join(". "), count: seen.count + 1, jobs }
        : { ...seen, jobs }
    );
  }

  return (
    <div className="sr-only" role="status">
      {/* A new node per announcement, so a text equal to the previous one is read out too. */}
      <span key={seen.count}>{seen.announcement}</span>
    </div>
  );
}
