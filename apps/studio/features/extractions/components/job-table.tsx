import type { ExtractionResponse } from "@form-lens/api-client/schemas/extraction-response";
import { ExtractionSort } from "@form-lens/api-client/schemas/extraction-sort";
import { SortOrder } from "@form-lens/api-client/schemas/sort-order";
import {
  Badge,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from "@szum-tech/design-system";
import { ArrowDownIcon, ArrowUpIcon } from "lucide-react";
import Link from "next/link";

import { type JobListParams, type JobSort, jobListHref } from "~/features/extractions/utils/job-list-params";
import { BADGE } from "~/features/extractions/utils/status-steps";

/** The same format as the status page, in UTC, so the text does not depend on where the server runs. */
const JOB_TIME = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });

const COLUMN_LABEL: Record<JobSort, string> = {
  created_at: "Submitted",
  filename: "File name",
  finished_at: "Finished",
  status: "Status",
  template_name: "Form"
};

type JobTableProps = {
  jobs: Array<ExtractionResponse>;
  /** The parsed URL of the list; the header links keep its filters. */
  params: JobListParams;
};

function JobTime({ value }: { value: string }) {
  return <time dateTime={value}>{JOB_TIME.format(new Date(value))}</time>;
}

function SortableHead({ column, params }: { column: JobSort; params: JobListParams }) {
  const isActive = params.sort === column;
  const isAscending = isActive && params.order === SortOrder.enum.asc;
  const nextOrder = isAscending ? SortOrder.enum.desc : SortOrder.enum.asc;
  const Icon = isAscending ? ArrowUpIcon : ArrowDownIcon;

  return (
    <TableHead aria-sort={isActive ? (isAscending ? "ascending" : "descending") : undefined}>
      <Link
        className="inline-flex items-center gap-1 hover:underline"
        href={jobListHref(params, { order: nextOrder, sort: column })}
      >
        {COLUMN_LABEL[column]}
        {isActive ? <Icon aria-hidden className="size-4" /> : null}
      </Link>
    </TableHead>
  );
}

/** One row per job; the file name opens the job. */
export function JobTable({ jobs, params }: JobTableProps) {
  return (
    <Table>
      <TableCaption className="sr-only">Jobs</TableCaption>
      <TableHeader>
        <TableRow>
          {ExtractionSort.options.map((column) => (
            <SortableHead column={column} key={column} params={params} />
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {jobs.map((job) => (
          <TableRow key={job.id}>
            <TableCell>
              <Link
                className="block max-w-64 truncate underline underline-offset-4 focus-visible:break-all focus-visible:whitespace-normal"
                href={`/jobs/${job.id}`}
                title={job.filename ?? undefined}
              >
                {job.filename ? job.filename : <span className="text-muted-foreground">No file name</span>}
              </Link>
            </TableCell>
            <TableCell>{job.template_name}</TableCell>
            <TableCell>
              <Badge variant={BADGE[job.status].variant}>{BADGE[job.status].label}</Badge>
            </TableCell>
            <TableCell>
              <JobTime value={job.created_at} />
            </TableCell>
            <TableCell>
              {job.finished_at ? (
                <JobTime value={job.finished_at} />
              ) : (
                <>
                  <span aria-hidden className="text-muted-foreground">
                    —
                  </span>
                  <span className="sr-only">Not finished</span>
                </>
              )}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
