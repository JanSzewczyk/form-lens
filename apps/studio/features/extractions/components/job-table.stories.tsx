import { getExtractionResponseMock } from "@form-lens/api-client/mocks/model";
import { expect } from "storybook/test";
import preview from "~/.storybook/preview";
import { parseJobListParams } from "~/features/extractions/utils/job-list-params";

import { JobTable } from "./job-table";

const LONG_NAME = `${"quarterly-supplier-invoice-".repeat(6)}.pdf`;

const JOBS = [
  getExtractionResponseMock({
    created_at: "2026-11-18T09:05:00Z",
    filename: LONG_NAME,
    finished_at: "2026-11-18T09:07:00Z",
    id: "job-1",
    status: "completed",
    template_name: "VAT invoice"
  }),
  getExtractionResponseMock({
    created_at: "2026-11-17T11:00:00Z",
    filename: null,
    finished_at: null,
    id: "job-2",
    status: "pending",
    template_name: "Lease agreement"
  })
];

const meta = preview.meta({
  args: { jobs: JOBS, params: parseJobListParams({}) },
  component: JobTable,
  title: "Features/Extractions/Job Table"
});

export const NewestFirst = meta.story({});

NewestFirst.test("Opens a job from its row and keeps the full name in a title", async ({ canvas }) => {
  const link = canvas.getByRole("link", { name: LONG_NAME });

  await expect(link).toHaveAttribute("href", "/jobs/job-1");
  await expect(link).toHaveAttribute("title", LONG_NAME);
  await expect(canvas.getByRole("link", { name: "No file name" })).toHaveAttribute("href", "/jobs/job-2");
  await expect(canvas.getByText("Not finished")).toBeInTheDocument();
});

NewestFirst.test("Truncates a long file name and shows all of it on keyboard focus", async ({ canvas, userEvent }) => {
  const link = canvas.getByRole("link", { name: LONG_NAME });
  await expect(link.scrollWidth).toBeGreaterThan(link.clientWidth);

  /** The five header links come before the first row. */
  for (let step = 0; step < 6; step += 1) {
    await userEvent.tab();
  }

  await expect(link).toHaveFocus();
  await expect(link.matches(":focus-visible")).toBe(true);
  await expect(link.scrollWidth).toBeLessThanOrEqual(link.clientWidth);
});

export const SortedByFileName = meta.story({
  args: { params: parseJobListParams({ order: "asc", sort: "filename" }) }
});

SortedByFileName.test("Marks the sorted column and links it to the descending order", async ({ canvas }) => {
  await expect(canvas.getByRole("columnheader", { name: "File name" })).toHaveAttribute("aria-sort", "ascending");
  await expect(canvas.getByRole("columnheader", { name: "Status" })).not.toHaveAttribute("aria-sort");
  await expect(canvas.getByRole("link", { name: "File name" })).toHaveAttribute("href", "/jobs?sort=filename");
});
