import { ApiError, ApiErrorCode, ApiFailure } from "@form-lens/api-client";
import { getExtractionResponseMock } from "@form-lens/api-client/mocks/model";
import * as React from "react";
import { expect, waitFor } from "storybook/test";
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

/** The filtered form is not the first one, so falling back to the first option is visible. */
const FORM_OPTIONS = [
  { id: "1b8f0a52-7d3e-4c11-9a2b-5e6f7a8b9c0d", name: "Lease agreement" },
  { id: "3f0a6a52-6c1e-4a4b-9c55-0d4f4a3b2c11", name: "VAT invoice" },
  { id: "9c2d4e6f-1a3b-4d5c-8e7f-0a1b2c3d4e5f", name: "Receipt" }
];
const FILTERED_FORM_ID = "3f0a6a52-6c1e-4a4b-9c55-0d4f4a3b2c11";

/**
 * Stands for the page across refreshes: a failed one brings the error and no form options to the same mounted list, a
 * later one brings both back.
 */
function RefreshedList({ forms, params, result }: React.ComponentProps<typeof JobList>) {
  const [isDown, setDown] = React.useState(false);

  return (
    <>
      <button onClick={() => setDown(!isDown)} type="button">
        {isDown ? "Recover the API" : "Fail the refresh"}
      </button>
      <JobList forms={isDown ? [] : forms} params={params} result={isDown ? UNAVAILABLE : result} />
    </>
  );
}

export const FailedRefresh = meta.story({
  args: { forms: FORM_OPTIONS, params: parseJobListParams({ form: FILTERED_FORM_ID }) },
  render: (args) => <RefreshedList {...args} />
});

FailedRefresh.test(
  "Keeps the chosen form when a refresh fails and after it recovers (AC17)",
  async ({ canvas, userEvent }) => {
    const select = canvas.getByRole("combobox", { name: "Form" });
    function submittedForm() {
      return new FormData(canvas.getByRole<HTMLFormElement>("form", { name: "Filter jobs" })).get("form");
    }
    await expect(select).toHaveValue(FILTERED_FORM_ID);

    await userEvent.click(canvas.getByRole("button", { name: "Fail the refresh" }));

    await expect(canvas.getByRole("alert")).toBeVisible();
    await expect(select).toHaveValue(FILTERED_FORM_ID);
    await expect(submittedForm()).toBe(FILTERED_FORM_ID);

    await userEvent.click(canvas.getByRole("button", { name: "Recover the API" }));

    await expect(canvas.getByRole("table")).toBeVisible();
    await expect(select).toHaveValue(FILTERED_FORM_ID);
    await expect(submittedForm()).toBe(FILTERED_FORM_ID);
    await expect(canvas.getByRole("option", { name: "VAT invoice", selected: true })).toBeInTheDocument();
  }
);

/** Every entry the filter form would send when "Apply filters" is pressed, without leaving the test page. */
async function applyFilters(form: HTMLElement, click: () => Promise<void>) {
  const sent: Array<Array<[string, FormDataEntryValue]>> = [];
  function capture(event: Event) {
    event.preventDefault();
    sent.push([...new FormData(event.target as HTMLFormElement)]);
  }
  form.addEventListener("submit", capture);
  await click();
  form.removeEventListener("submit", capture);
  return sent;
}

export const FailedRefreshOfSortedList = meta.story({
  args: {
    forms: FORM_OPTIONS,
    params: parseJobListParams({
      form: FILTERED_FORM_ID,
      order: "asc",
      page: "2",
      sort: "filename",
      status: "failed"
    })
  },
  render: (args) => <RefreshedList {...args} />
});

FailedRefreshOfSortedList.test(
  "Keeps every filter and the sort when a refresh fails (AC17)",
  async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Fail the refresh" }));

    await expect(canvas.getByRole("link", { name: "Retry" })).toHaveAttribute(
      "href",
      `/jobs?status=failed&form=${FILTERED_FORM_ID}&sort=filename&order=asc&page=2`
    );
    const sent = await applyFilters(canvas.getByRole("form", { name: "Filter jobs" }), () =>
      userEvent.click(canvas.getByRole("button", { name: "Apply filters" }))
    );
    await expect(sent).toEqual([
      [
        ["sort", "filename"],
        ["order", "asc"],
        ["status", "failed"],
        ["form", FILTERED_FORM_ID]
      ]
    ]);
  }
);

/** A refresh changes the page without a click, so these use `element.click()`, which leaves the focus where it is. */
export const RefreshUnderFocus = meta.story({
  args: { forms: FORM_OPTIONS },
  render: (args) => <RefreshedList {...args} />
});

RefreshUnderFocus.test(
  "Keeps the focus in the list when a refresh fails under a focused row link (AC17)",
  async ({ canvas }) => {
    canvas.getByRole("link", { name: "lease.pdf" }).focus();

    canvas.getByRole("button", { name: "Fail the refresh" }).click();

    await expect(await canvas.findByRole("alert")).toBeVisible();
    await expect(canvas.getByRole("region", { name: "Job list" })).toHaveFocus();
  }
);

RefreshUnderFocus.test(
  "Keeps the focus in the list when a refresh fails under a focused pager link (AC17)",
  async ({ canvas }) => {
    canvas.getByRole("link", { name: "Next" }).focus();

    canvas.getByRole("button", { name: "Fail the refresh" }).click();

    await expect(await canvas.findByRole("alert")).toBeVisible();
    await expect(canvas.getByRole("region", { name: "Job list" })).toHaveFocus();
  }
);

RefreshUnderFocus.test(
  "Keeps the focus in the list when a recovery removes the focused Retry (AC17)",
  async ({ canvas }) => {
    canvas.getByRole("button", { name: "Fail the refresh" }).click();
    (await canvas.findByRole("link", { name: "Retry" })).focus();

    canvas.getByRole("button", { name: "Recover the API" }).click();

    await expect(await canvas.findByRole("table")).toBeVisible();
    await expect(canvas.getByRole("region", { name: "Job list" })).toHaveFocus();
  }
);

/** Fails the refresh and recovers it, leaving the focus where it is. */
async function failAndRecover(canvas: { getByRole(role: string, options: object): HTMLElement }) {
  canvas.getByRole("button", { name: "Fail the refresh" }).click();
  await waitFor(() => expect(canvas.getByRole("alert", {})).toBeVisible());
  canvas.getByRole("button", { name: "Recover the API" }).click();
  await waitFor(() => expect(canvas.getByRole("table", {})).toBeVisible());
}

RefreshUnderFocus.test(
  "Keeps the focus in the list through a failure and a recovery under a focused sort link (AC17)",
  async ({ canvas }) => {
    canvas.getByRole("link", { name: "File name" }).focus();

    await failAndRecover(canvas);

    await expect(canvas.getByRole("region", { name: "Job list" })).toHaveFocus();
  }
);

RefreshUnderFocus.test(
  "Keeps a focused checkbox and its unapplied change through a failure and a recovery (AC17)",
  async ({ canvas, userEvent }) => {
    const checkbox = canvas.getByRole("checkbox", { name: "Failed" });
    await userEvent.click(checkbox);

    await failAndRecover(canvas);

    await expect(canvas.getByRole("checkbox", { name: "Failed" })).toBe(checkbox);
    await expect(checkbox).toBeChecked();
    await expect(checkbox).toHaveFocus();
  }
);

RefreshUnderFocus.test(
  "Takes no focus after the user clicked outside the list, through a failure and a recovery (AC17)",
  async ({ canvas, canvasElement, userEvent }) => {
    canvas.getByRole("link", { name: "lease.pdf" }).focus();
    await userEvent.click(canvasElement.ownerDocument.body);

    await failAndRecover(canvas);

    await expect(document.body).toHaveFocus();
  }
);

/** A form past the first page of forms, which the page looked up and put first. */
export const RefreshOfLookedUpForm = meta.story({
  args: { forms: FORM_OPTIONS, params: parseJobListParams({ form: FORM_OPTIONS[0]?.id }) },
  render: (args) => <RefreshedList {...args} />
});

RefreshOfLookedUpForm.test(
  "Keeps the focused select, its value and its DOM node through a failure and a recovery (AC17)",
  async ({ canvas }) => {
    const select = canvas.getByRole("combobox", { name: "Form" });
    const option = canvas.getByRole("option", { name: "Lease agreement" });
    select.focus();

    await failAndRecover(canvas);

    await expect(canvas.getByRole("combobox", { name: "Form" })).toBe(select);
    await expect(select).toHaveFocus();
    await expect(select).toHaveValue(FORM_OPTIONS[0]?.id);
    await expect(canvas.getByRole("option", { name: "Lease agreement" })).toBe(option);
  }
);

RefreshOfLookedUpForm.test(
  "Does not turn a form picked but not applied into All forms when a refresh fails (AC17)",
  async ({ canvas, userEvent }) => {
    const select = canvas.getByRole("combobox", { name: "Form" });
    const picked = canvas.getByRole<HTMLOptionElement>("option", { name: "Receipt" }).value;
    await userEvent.selectOptions(select, picked);

    await failAndRecover(canvas);

    await expect(select).toHaveValue(picked);
  }
);

/** Stands for one failed refresh after another: each click hands the list a new error. */
function RepeatedlyFailingList({ params }: React.ComponentProps<typeof JobList>) {
  const [failures, setFailures] = React.useState(1);

  return (
    <>
      <button onClick={() => setFailures((current) => current + 1)} type="button">
        Fail another refresh
      </button>
      <p>Failures: {failures}</p>
      <JobList forms={[]} params={params} result={[UNAVAILABLE[0] as ApiError, null]} />
    </>
  );
}

export const FailedAgain = meta.story({
  args: { result: UNAVAILABLE },
  render: (args) => <RepeatedlyFailingList {...args} />
});

FailedAgain.test("Keeps the focus on the same Retry through another failed refresh (AC17)", async ({ canvas }) => {
  const retry = canvas.getByRole("link", { name: "Retry" });
  retry.focus();

  canvas.getByRole("button", { name: "Fail another refresh" }).click();

  await expect(await canvas.findByText("Failures: 2")).toBeVisible();
  await expect(canvas.getByRole("link", { name: "Retry" })).toBe(retry);
  await expect(retry).toHaveFocus();
});

const NEXT_FILTERED_FORM_ID = "9c2d4e6f-1a3b-4d5c-8e7f-0a1b2c3d4e5f";

/** Stands for a client navigation to another filter and sort that fails: new params and the error in one render. */
function NavigationToFailure({ forms, params, result }: React.ComponentProps<typeof JobList>) {
  const [hasNavigated, setNavigated] = React.useState(false);

  return (
    <>
      <button onClick={() => setNavigated(true)} type="button">
        Navigate while the API is down
      </button>
      <JobList
        forms={hasNavigated ? [] : forms}
        params={
          hasNavigated ? parseJobListParams({ form: NEXT_FILTERED_FORM_ID, order: "asc", sort: "status" }) : params
        }
        result={hasNavigated ? UNAVAILABLE : result}
      />
    </>
  );
}

export const FailedNavigation = meta.story({
  args: { forms: FORM_OPTIONS, params: parseJobListParams({ form: FILTERED_FORM_ID }) },
  render: (args) => <NavigationToFailure {...args} />
});

FailedNavigation.test(
  "Carries the new form and sort into the error state after a navigation (AC17)",
  async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Navigate while the API is down" }));

    await expect(canvas.getByRole("alert")).toBeVisible();
    const sent = await applyFilters(canvas.getByRole("form", { name: "Filter jobs" }), () =>
      userEvent.click(canvas.getByRole("button", { name: "Apply filters" }))
    );
    await expect(sent).toEqual([
      [
        ["sort", "status"],
        ["order", "asc"],
        ["form", NEXT_FILTERED_FORM_ID]
      ]
    ]);
  }
);

/** Stands for the page: following "Next" hands the same list the rows and params of the next page. */
function NavigatingList({ params }: React.ComponentProps<typeof JobList>) {
  const [page, setPage] = React.useState(params.page);

  function followNext(event: React.MouseEvent) {
    if ((event.target as Element).closest('a[rel="next"]')) {
      event.preventDefault();
      setPage(page + 1);
    }
  }

  return (
    <div onClickCapture={followNext}>
      <JobList forms={[]} params={{ ...params, page }} result={listed(page === 3 ? JOBS.slice(0, 1) : [...JOBS], 45)} />
    </div>
  );
}

export const BeforeLastPage = meta.story({
  args: { params: parseJobListParams({ page: "2" }) },
  render: (args) => <NavigatingList {...args} />
});

BeforeLastPage.test(
  "Keeps the focus in the pager when the list reaches its last page",
  async ({ canvas, userEvent }) => {
    canvas.getByRole("link", { name: "Next" }).focus();
    await userEvent.keyboard("{Enter}");

    await expect(canvas.getByRole("button", { name: "Next" })).toBeDisabled();
    await expect(canvas.getByText("Page 3 of 3 · 45 jobs")).toHaveFocus();
  }
);
