import { Skeleton } from "@szum-tech/design-system";

export default function JobLoading() {
  return (
    <div aria-busy="true" aria-label="Loading job" className="flex flex-col gap-7" role="status">
      <div className="flex flex-col gap-2">
        <Skeleton className="h-9 w-56" />
        <Skeleton className="h-5 w-96 max-w-full" />
      </div>
      <div className="flex min-w-0 flex-wrap items-start gap-5">
        <Skeleton className="h-72 min-w-0 flex-[999_1_520px]" />
        <Skeleton className="h-72 min-w-0 flex-[1_1_280px]" />
      </div>
    </div>
  );
}
