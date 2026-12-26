import type { ExtractionStatus } from "@form-lens/api-client/schemas/extraction-status";

import { FINAL_STATUSES } from "~/features/extractions/schemas/extraction";

/** What the refresh and its announcements read of a job on the page. */
export type RefreshedJob = { id: string; filename: string | null; status: ExtractionStatus };

/** The part of `document` the refresh needs, so a test can hand it a plain `EventTarget`. */
type VisibilitySource = Pick<Document, "hidden" | "addEventListener" | "removeEventListener">;

type JobListRefreshOptions = {
  hasUnfinished: boolean;
  visibility: VisibilitySource;
  /** Whether the server has yet to answer the last refresh. */
  isPending(): boolean;
  onRefresh(): void;
};

const REFRESH_INTERVAL_MS = 3000;

export function hasUnfinishedJob(jobs: ReadonlyArray<RefreshedJob>): boolean {
  return jobs.some((job) => !FINAL_STATUSES.includes(job.status));
}

/** The jobs of `current` whose status differs from `previous`; a job only one of them has is not a change. */
export function findStatusChanges(
  previous: ReadonlyArray<RefreshedJob>,
  current: ReadonlyArray<RefreshedJob>
): Array<RefreshedJob> {
  const previousStatuses = new Map(previous.map((job) => [job.id, job.status]));

  return current.filter((job) => previousStatuses.has(job.id) && previousStatuses.get(job.id) !== job.status);
}

/**
 * The unfinished jobs of `previous` that `current` no longer has: their status may have changed as they left the page.
 * A finished job cannot change any more, so one that leaves (its result expired) is not among them.
 */
export function findDepartedJobs(
  previous: ReadonlyArray<RefreshedJob>,
  current: ReadonlyArray<RefreshedJob>
): Array<RefreshedJob> {
  const currentIds = new Set(current.map((job) => job.id));

  return previous.filter((job) => !FINAL_STATUSES.includes(job.status) && !currentIds.has(job.id));
}

/**
 * Calls `onRefresh` every 3 s while a job is unfinished; with none, it does nothing. The visibility rules are those of
 * `startExtractionPoller`: nothing while the tab is hidden, and once at once when it is visible again. Neither calls
 * it while a refresh is pending: in Next.js a new `router.refresh()` supersedes the pending one, so a server render
 * slower than the interval would never commit. Returns `stop`.
 */
export function startJobListRefresh({
  hasUnfinished,
  visibility,
  isPending,
  onRefresh
}: JobListRefreshOptions): () => void {
  if (!hasUnfinished) {
    return () => undefined;
  }

  let timer: ReturnType<typeof setInterval> | undefined;

  function pause() {
    clearInterval(timer);
    timer = undefined;
  }

  function refresh() {
    if (!isPending()) {
      onRefresh();
    }
  }

  function resume() {
    pause();
    if (!visibility.hidden) {
      timer = setInterval(() => refresh(), REFRESH_INTERVAL_MS);
    }
  }

  function handleVisibilityChange() {
    if (visibility.hidden) {
      pause();
      return;
    }
    refresh();
    resume();
  }

  visibility.addEventListener("visibilitychange", handleVisibilityChange);
  resume();

  return () => {
    pause();
    visibility.removeEventListener("visibilitychange", handleVisibilityChange);
  };
}
