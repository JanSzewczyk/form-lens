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
