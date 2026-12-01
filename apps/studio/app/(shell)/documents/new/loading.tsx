import { Skeleton } from "@szum-tech/design-system";

const PLACEHOLDER_IDS = ["a", "b", "c"];

export default function NewDocumentLoading() {
  return (
    <div aria-busy="true" aria-label="Loading new document" className="flex flex-col gap-7" role="status">
      <div className="flex flex-col gap-2">
        <Skeleton className="h-9 w-52" />
        <Skeleton className="h-5 w-96 max-w-full" />
      </div>
      <Skeleton className="h-12 w-full" />
      <div className="flex flex-col gap-4">
        {PLACEHOLDER_IDS.map((id) => (
          <Skeleton className="h-20 w-full" key={id} />
        ))}
      </div>
    </div>
  );
}
