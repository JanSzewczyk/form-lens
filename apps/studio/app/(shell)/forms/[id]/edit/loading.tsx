import { Skeleton } from "@szum-tech/design-system";

const FIELD_ROW_IDS = ["a", "b", "c"];

export default function EditFormLoading() {
  return (
    <div aria-busy="true" aria-label="Loading form" className="flex flex-col gap-7" role="status">
      <div className="flex flex-col gap-2">
        <Skeleton className="h-9 w-48" />
        <Skeleton className="h-5 w-96 max-w-full" />
      </div>
      <div className="flex flex-col gap-5">
        <Skeleton className="h-10 w-full max-w-xl" />
        <Skeleton className="h-20 w-full max-w-xl" />
        {FIELD_ROW_IDS.map((id) => (
          <Skeleton className="h-16 w-full" key={id} />
        ))}
      </div>
    </div>
  );
}
