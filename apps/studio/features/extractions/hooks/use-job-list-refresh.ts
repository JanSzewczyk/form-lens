import { useRouter } from "next/navigation";
import * as React from "react";

import { checkExtraction, ExtractionPollUpdateKind } from "~/features/extractions/utils/extraction-poller";
import {
  findDepartedJobs,
  findStatusChanges,
  hasUnfinishedJob,
  type RefreshedJob,
  startJobListRefresh
} from "~/features/extractions/utils/job-list-refresh";
import { BADGE } from "~/features/extractions/utils/status-steps";

/** How many announcements stay in the live region, so a later one does not remove one still to be read. */
const KEPT_ANNOUNCEMENTS = 5;

type Announcement = { key: number; text: string };

function nameOf({ filename }: RefreshedJob): string {
  return filename ? filename : "No file name";
}

function describeChange(job: RefreshedJob): string {
  return `${nameOf(job)}: ${BADGE[job.status].label}`;
}

/**
 * What to say about a job that left the page: it may only have been pushed off it, so the Studio route is asked for its
 * status. `null` when that is the one last seen.
 */
async function describeDeparture(job: RefreshedJob): Promise<string | null> {
  const update = await checkExtraction(`/api/extractions/${encodeURIComponent(job.id)}`);

  if (update.kind !== ExtractionPollUpdateKind.found) {
    return `${nameOf(job)}: No longer in this list`;
  }
  const { status } = update.extraction;
  return status === job.status ? null : describeChange({ ...job, status });
}

/**
 * The status changes of the list's jobs, each announced once: those seen on the page, and those of unfinished jobs that
 * left it. Jobs are compared only within one `viewKey` (page, sort and filters) and only between loads that succeeded.
 */
export function useJobListAnnouncements({
  jobs,
  viewKey,
  isLoadFailed
}: {
  jobs: ReadonlyArray<RefreshedJob>;
  viewKey: string;
  isLoadFailed: boolean;
}): Array<Announcement> {
  const [announcements, setAnnouncements] = React.useState<Array<Announcement>>([]);
  /** The jobs of the last load that succeeded. */
  const baseline = React.useRef({ jobs, viewKey });
  /** The view on screen now, which a lookup that answers late is checked against. */
  const currentViewKey = React.useRef(viewKey);

  /**
   * The baseline is replaced before any lookup starts, so a repeated run of the effect finds nothing to announce. There
   * is no cleanup: the next refresh must not abort a lookup, and each one has its own deadline.
   */
  React.useEffect(() => {
    currentViewKey.current = viewKey;
    if (isLoadFailed) {
      return;
    }
    const previous = baseline.current;
    baseline.current = { jobs, viewKey };
    if (previous.viewKey !== viewKey) {
      return;
    }

    function announce(texts: Array<string>) {
      if (texts.length > 0) {
        setAnnouncements((current) =>
          [...current, { key: (current.at(-1)?.key ?? 0) + 1, text: texts.join(". ") }].slice(-KEPT_ANNOUNCEMENTS)
        );
      }
    }

    announce(findStatusChanges(previous.jobs, jobs).map(describeChange));

    const departed = findDepartedJobs(previous.jobs, jobs);
    if (departed.length > 0) {
      void Promise.all(departed.map((job) => describeDeparture(job))).then((texts) => {
        if (currentViewKey.current === viewKey) {
          announce(texts.filter((text) => text !== null));
        }
      });
    }
  }, [jobs, viewKey, isLoadFailed]);

  return announcements;
}

/** Re-renders the route from the server while a shown job is unfinished; see `startJobListRefresh` for the rules. */
export function useJobListRefresh(jobs: ReadonlyArray<RefreshedJob>): void {
  const router = useRouter();
  /** The effect depends on this, not on `jobs`: every refresh brings a new array and would restart the timer. */
  const hasUnfinished = hasUnfinishedJob(jobs);

  const [isPending, startTransition] = React.useTransition();
  /** A ref, so the timer reads the current value without restarting whenever it changes. */
  const pending = React.useRef(false);
  React.useEffect(() => {
    pending.current = isPending;
  }, [isPending]);

  React.useEffect(
    () =>
      startJobListRefresh({
        hasUnfinished,
        isPending: () => pending.current,
        onRefresh: () => startTransition(() => router.refresh()),
        visibility: document
      }),
    [hasUnfinished, router]
  );
}
