import { Skeleton } from "@szum-tech/design-system";

const PLACEHOLDER_IDS = ["a", "b", "c", "d", "e", "f"];

export default function JobsLoading() {
  return (
    <div aria-busy="true" aria-label="Loading jobs" className="flex flex-col gap-7" role="status">
      <div className="flex flex-col gap-2">
        <Skeleton className="h-9 w-40" />
        <Skeleton className="h-5 w-72" />
      </div>
      <Skeleton className="h-16 w-full max-w-3xl" />
      <div className="flex flex-col gap-2">
        {PLACEHOLDER_IDS.map((id) => (
          <Skeleton className="h-10 w-full" key={id} />
        ))}
      </div>
    </div>
  );
}
