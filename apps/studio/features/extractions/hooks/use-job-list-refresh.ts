import { useRouter } from "next/navigation";
import * as React from "react";

import {
  hasUnfinishedJob,
  type RefreshedJob,
  startJobListRefresh
} from "~/features/extractions/utils/job-list-refresh";

/** Re-renders the route from the server while a shown job is unfinished; see `startJobListRefresh` for the rules. */
export function useJobListRefresh(jobs: ReadonlyArray<RefreshedJob>): void {
  const router = useRouter();
  /** The effect depends on this, not on `jobs`: every refresh brings a new array and would restart the timer. */
  const hasUnfinished = hasUnfinishedJob(jobs);

  React.useEffect(
    () => startJobListRefresh({ hasUnfinished, onRefresh: () => router.refresh(), visibility: document }),
    [hasUnfinished, router]
  );
}
