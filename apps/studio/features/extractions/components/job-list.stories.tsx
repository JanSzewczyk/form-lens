import { ApiError, ApiErrorCode, ApiFailure } from "@form-lens/api-client";
import { getExtractionResponseMock } from "@form-lens/api-client/mocks/model";
import { expect } from "storybook/test";
import preview from "~/.storybook/preview";
import { parseJobListParams } from "~/features/extractions/utils/job-list-params";

import { JobList } from "./job-list";

const JOBS = [
  getExtractionResponseMock({
    filename: "invoice-march.pdf",
    finished_at: "2026-11-18T09:07:00Z",
    id: "job-1",
    status: "completed",
    template_name: "VAT invoice"
  }),
  getExtractionResponseMock({
    filename: "lease.pdf",
    finished_at: null,
    id: "job-2",
    status: "running",
    template_name: "Lease agreement"
  })
];

type Result = Parameters<typeof JobList>[0]["result"];

function listed(items: typeof JOBS, total: number): Result {
  return [null, { items, total }];
}

const UNAVAILABLE: Result = [
  new ApiError(ApiErrorCode.UNAVAILABLE, "The API did not answer.", true, { failure: ApiFailure.NETWORK }),
  null
];

const meta = preview.meta({
  args: { forms: [], params: parseJobListParams({}), result: listed(JOBS, 45) },
  component: JobList,
  title: "Features/Extractions/Job List"
});

export const FirstPage = meta.story({});

FirstPage.test("Shows a row per job and the position", async ({ canvas }) => {
  await expect(canvas.getAllByRole("row")).toHaveLength(JOBS.length + 1);
  await expect(canvas.getByText("Page 1 of 3 · 45 jobs")).toBeVisible();
  await expect(canvas.getByRole("button", { name: "Previous" })).toBeDisabled();
  await expect(canvas.getByRole("link", { name: "Next" })).toHaveAttribute("href", "/jobs?page=2");
});

export const SortedByStatus = meta.story({
  args: { params: parseJobListParams({ order: "desc", sort: "status" }) }
});

SortedByStatus.test("Shows the sort direction on the sorted column", async ({ canvas }) => {
  await expect(canvas.getByRole("columnheader", { name: "Status" })).toHaveAttribute("aria-sort", "descending");
});

export const NoJobs = meta.story({ args: { result: listed([], 0) } });

NoJobs.test("Offers to upload a document", async ({ canvas }) => {
  await expect(canvas.getByText("No jobs yet")).toBeVisible();
  await expect(canvas.getByRole("link", { name: "Upload a document" })).toHaveAttribute("href", "/documents/new");
});

export const NoMatch = meta.story({
  args: { params: parseJobListParams({ status: "failed" }), result: listed([], 0) }
});

NoMatch.test("Offers to clear the filters", async ({ canvas }) => {
  await expect(canvas.getByText("No jobs match the filters")).toBeVisible();
  await expect(canvas.getByRole("link", { name: "Show all jobs" })).toHaveAttribute("href", "/jobs");
});

export const PastTheEnd = meta.story({
  args: { params: parseJobListParams({ page: "9" }), result: listed([], 45) }
});

PastTheEnd.test("Offers the way back to the first page", async ({ canvas }) => {
  await expect(canvas.getByRole("link", { name: "Back to the first page" })).toHaveAttribute("href", "/jobs");
});

export const ApiUnavailable = meta.story({
  args: { params: parseJobListParams({ sort: "filename", status: "failed" }), result: UNAVAILABLE }
});

ApiUnavailable.test("Shows the error with a retry and keeps the filters", async ({ canvas }) => {
  await expect(canvas.getByRole("alert")).toHaveTextContent("The jobs could not be loaded");
  await expect(canvas.getByRole("link", { name: "Retry" })).toHaveAttribute(
    "href",
    "/jobs?status=failed&sort=filename"
  );
  await expect(canvas.getByRole("checkbox", { name: "Failed" })).toBeChecked();
});
