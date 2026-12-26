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
  /** The jobs of the last load that succeeded; `null` once another view failed to load. */
  const baseline = React.useRef<{ jobs: ReadonlyArray<RefreshedJob>; viewKey: string } | null>({ jobs, viewKey });
  /** The lookups not answered yet, by job id. A lookup removed or replaced here announces nothing. */
  const pendingLookups = React.useRef(new Map<string, { lastSeen: RefreshedJob }>());

  /**
   * The baseline is replaced before any lookup starts, so a repeated run of the effect finds nothing to announce. There
   * is no cleanup: the next refresh must not abort a lookup, and each one has its own deadline.
   */
  React.useEffect(() => {
    const previous = baseline.current;
    const isSameView = previous?.viewKey === viewKey;
    if (!isSameView) {
      pendingLookups.current.clear();
    }
    if (isLoadFailed) {
      /** The user has moved on, so coming back to the old view must not report what changed meanwhile. */
      if (!isSameView) {
        baseline.current = null;
      }
      return;
    }
    baseline.current = { jobs, viewKey };
    if (!previous || !isSameView) {
      return;
    }

    function announce(texts: Array<string>) {
      if (texts.length > 0) {
        setAnnouncements((current) =>
          [...current, { key: (current.at(-1)?.key ?? 0) + 1, text: texts.join(". ") }].slice(-KEPT_ANNOUNCEMENTS)
        );
      }
    }

    /** A job back before its lookup answered is compared on the page instead, with the status last seen there. */
    const returned = jobs.flatMap(({ id }) => {
      const lookup = pendingLookups.current.get(id);
      pendingLookups.current.delete(id);
      return lookup ? [lookup.lastSeen] : [];
    });
    announce(findStatusChanges([...previous.jobs, ...returned], jobs).map(describeChange));

    const lookups = findDepartedJobs(previous.jobs, jobs).map((job) => {
      const lookup = { lastSeen: job };
      pendingLookups.current.set(job.id, lookup);
      return lookup;
    });
    if (lookups.length > 0) {
      void Promise.all(
        lookups.map(async (lookup) => ({ lookup, text: await describeDeparture(lookup.lastSeen) }))
      ).then((answers) => {
        const texts = answers.flatMap(({ lookup, text }) => {
          const { id } = lookup.lastSeen;
          if (pendingLookups.current.get(id) !== lookup) {
            return [];
          }
          pendingLookups.current.delete(id);
          return text === null ? [] : [text];
        });
        announce(texts);
      });
    }
  }, [jobs, viewKey, isLoadFailed]);

  return announcements;
}

/**
 * Re-renders the route from the server while a shown job is unfinished; see `startJobListRefresh` for the rules. A failed
 * load says nothing about the jobs, and a list filtered by an unverified form may be filtered by a deleted one, so the
 * refreshing also goes on while the last load that could be trusted had an unfinished job.
 */
export function useJobListRefresh({
  jobs,
  isLoadFailed,
  isFilterUnverified
}: {
  jobs: ReadonlyArray<RefreshedJob>;
  isLoadFailed: boolean;
  isFilterUnverified: boolean;
}): void {
  const router = useRouter();
  /** A failed load has no jobs. */
  const isUnfinishedShown = hasUnfinishedJob(jobs);
  const isVerified = !isLoadFailed && !isFilterUnverified;
  /** State, adjusted while rendering, because a ref must not be read there. */
  const [verifiedHadUnfinished, setVerifiedHadUnfinished] = React.useState(() => isVerified && isUnfinishedShown);
  const [loadedHadUnfinished, setLoadedHadUnfinished] = React.useState(() => isUnfinishedShown);
  if (isVerified && verifiedHadUnfinished !== isUnfinishedShown) {
    setVerifiedHadUnfinished(isUnfinishedShown);
  }
  if (!isLoadFailed && loadedHadUnfinished !== isUnfinishedShown) {
    setLoadedHadUnfinished(isUnfinishedShown);
  }
  /** The effect depends on this, not on `jobs`: every refresh brings a new array and would restart the timer. */
  const hasUnfinished =
    isUnfinishedShown || (!isVerified && verifiedHadUnfinished) || (isLoadFailed && loadedHadUnfinished);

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
