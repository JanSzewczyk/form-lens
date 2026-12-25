import * as React from "react";
import { expect } from "storybook/test";
import preview from "~/.storybook/preview";
import { parseJobListParams } from "~/features/extractions/utils/job-list-params";

import { JobFilters } from "./job-filters";

const FORM_ID = "3f0a6a52-6c1e-4a4b-9c55-0d4f4a3b2c11";
const FORMS = [{ id: FORM_ID, name: "VAT invoice" }];

const FILTERED = parseJobListParams({
  form: FORM_ID,
  order: "asc",
  page: "3",
  sort: "filename",
  status: ["failed", "completed"]
});

/** What the browser would send when the form is submitted. */
function submitted(form: HTMLElement): URLSearchParams {
  const query = new URLSearchParams();
  for (const [name, value] of new FormData(form as HTMLFormElement)) {
    query.append(name, String(value));
  }
  return query;
}

const meta = preview.meta({
  args: { forms: FORMS, params: parseJobListParams({}) },
  component: JobFilters,
  title: "Features/Extractions/Job Filters"
});

export const NoFilters = meta.story({});

NoFilters.test("Submits the chosen statuses and form", async ({ canvas, userEvent }) => {
  await userEvent.click(canvas.getByRole("checkbox", { name: "Failed" }));
  await userEvent.click(canvas.getByRole("checkbox", { name: "Waiting" }));
  await userEvent.selectOptions(canvas.getByRole("combobox", { name: "Form" }), "VAT invoice");

  const query = submitted(canvas.getByRole("form", { name: "Filter jobs" }));

  await expect(query.getAll("status")).toEqual(["pending", "failed"]);
  await expect(query.get("form")).toBe(FORM_ID);
});

export const Filtered = meta.story({ args: { params: FILTERED } });

Filtered.test("Submits the filters and the sort, without the page", async ({ canvas }) => {
  const query = submitted(canvas.getByRole("form", { name: "Filter jobs" }));

  await expect(query.getAll("status")).toEqual(["completed", "failed"]);
  await expect(query.get("form")).toBe(FORM_ID);
  await expect(query.get("sort")).toBe("filename");
  await expect(query.get("order")).toBe("asc");
  await expect(query.has("page")).toBe(false);
});

Filtered.test("Applying a changed filter on page 3 asks for page 1", async ({ canvas, userEvent }) => {
  const form = canvas.getByRole("form", { name: "Filter jobs" });
  const sent: Array<URLSearchParams> = [];
  form.addEventListener("submit", (event) => {
    /** The real navigation would unload the test page. */
    event.preventDefault();
    sent.push(submitted(form));
  });

  await userEvent.click(canvas.getByRole("checkbox", { name: "Failed" }));
  await userEvent.click(canvas.getByRole("button", { name: "Apply filters" }));

  await expect(sent).toHaveLength(1);
  const query = sent[0] ?? new URLSearchParams();
  await expect(
    parseJobListParams({
      form: query.get("form") ?? undefined,
      order: query.get("order") ?? undefined,
      page: query.get("page") ?? undefined,
      sort: query.get("sort") ?? undefined,
      status: query.getAll("status")
    })
  ).toEqual({ order: "asc", page: 1, sort: "filename", status: ["completed"], templateId: FORM_ID });
});

/** Stands in for a client navigation to the unfiltered list, which keeps the component mounted. */
function NavigatingFilters() {
  const [params, setParams] = React.useState(FILTERED);
  return (
    <>
      <button onClick={() => setParams(parseJobListParams({}))} type="button">
        Navigate to all jobs
      </button>
      <JobFilters forms={FORMS} params={params} />
    </>
  );
}

export const AfterNavigation = meta.story({ render: () => <NavigatingFilters /> });

AfterNavigation.test("Resets the controls when the filters in the URL change", async ({ canvas, userEvent }) => {
  await userEvent.click(canvas.getByRole("button", { name: "Navigate to all jobs" }));

  await expect(canvas.getByRole("checkbox", { name: "Failed" })).not.toBeChecked();
  await expect(canvas.getByRole("combobox", { name: "Form" })).toHaveValue("");
});
