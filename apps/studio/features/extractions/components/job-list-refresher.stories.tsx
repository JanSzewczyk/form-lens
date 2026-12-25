import { getExtractionResponseMock } from "@form-lens/api-client/mocks/model";
import { ExtractionStatus } from "@form-lens/api-client/schemas/extraction-status";
import { getRouter } from "@storybook/nextjs-vite/navigation.mock";
import * as React from "react";
import { expect, waitFor } from "storybook/test";
import preview from "~/.storybook/preview";

import { JobListRefresher } from "./job-list-refresher";

type Jobs = React.ComponentProps<typeof JobListRefresher>["jobs"];

function jobWith(id: string, filename: string | null, status: ExtractionStatus): Jobs[number] {
  return getExtractionResponseMock({ filename, id, status });
}

const INVOICE_PENDING = jobWith("job-1", "invoice.pdf", ExtractionStatus.enum.pending);
const INVOICE_COMPLETED = jobWith("job-1", "invoice.pdf", ExtractionStatus.enum.completed);
const LEASE_PENDING = jobWith("job-2", "lease.pdf", ExtractionStatus.enum.pending);
const LEASE_FAILED = jobWith("job-2", "lease.pdf", ExtractionStatus.enum.failed);
const FIRST_UNNAMED_PENDING = jobWith("job-3", null, ExtractionStatus.enum.pending);
const FIRST_UNNAMED_COMPLETED = jobWith("job-3", null, ExtractionStatus.enum.completed);
const SECOND_UNNAMED_PENDING = jobWith("job-4", null, ExtractionStatus.enum.pending);
const SECOND_UNNAMED_COMPLETED = jobWith("job-4", null, ExtractionStatus.enum.completed);

/**
 * Stands for the page: each `router.refresh()` hands the refresher the next of `answers` (the last one repeats) as a
 * new array, the way a server render does. The count of refreshes is shown, so a test can wait for one that changed
 * nothing.
 */
function RefreshedPage({ initial, answers }: { initial: Jobs; answers: Array<Jobs> }) {
  const [page, setPage] = React.useState({ jobs: initial, refreshes: 0 });

  React.useEffect(() => {
    getRouter().refresh.mockImplementation(() =>
      setPage(({ jobs, refreshes }) => ({
        jobs: [...(answers[Math.min(refreshes, answers.length - 1)] ?? jobs)],
        refreshes: refreshes + 1
      }))
    );
  }, [answers]);

  return (
    <>
      <p>Refreshes: {page.refreshes}</p>
      <JobListRefresher jobs={page.jobs} />
    </>
  );
}

/** Sets the tab's visibility on the real `document`, which the refresh reads and listens to. */
function defineTabHidden(isHidden: boolean) {
  Object.defineProperty(document, "hidden", { configurable: true, get: () => isHidden });
}

function setTabHidden(isHidden: boolean) {
  defineTabHidden(isHidden);
  document.dispatchEvent(new Event("visibilitychange"));
}

/** A tab that is left and opened again refreshes at once, so a test need not wait for the 3 s timer. */
function returnToTab() {
  setTabHidden(true);
  setTabHidden(false);
}

/**
 * Returns to the tab until the `count`th refresh is sent: a return sends none while the previous one is pending, which
 * it can still be for a moment after its answer is on screen.
 */
function refreshByReturningToTab(count: number) {
  return waitFor(async () => {
    if (getRouter().refresh.mock.calls.length < count) {
      returnToTab();
    }
    await expect(getRouter().refresh).toHaveBeenCalledTimes(count);
  });
}

/** Collects every change of the live region's content, which is what a screen reader reacts to. */
function watchRegion(region: HTMLElement) {
  const changes: Array<MutationRecord> = [];
  const observer = new MutationObserver((records) => changes.push(...records));
  observer.observe(region, { characterData: true, childList: true, subtree: true });
  return changes;
}

/** Longer than the 3 s between refreshes: the absence of one can only be shown over a window. */
function waitPastInterval() {
  return new Promise((resolve) => setTimeout(resolve, 3500));
}

const meta = preview.meta({
  args: { jobs: [INVOICE_PENDING] },
  beforeEach: () => {
    getRouter().refresh.mockClear();
    defineTabHidden(false);
    return () => {
      Reflect.deleteProperty(document, "hidden");
    };
  },
  component: JobListRefresher,
  title: "Features/Extractions/Job List Refresher"
});

export const UnfinishedJob = meta.story({});

UnfinishedJob.test("Refreshes the page every 3 s without a reload (AC18)", async () => {
  await expect(getRouter().refresh).not.toHaveBeenCalled();

  await waitFor(() => expect(getRouter().refresh).toHaveBeenCalledTimes(2), { timeout: 8000 });
});

export const StatusChange = meta.story({
  args: { jobs: [INVOICE_PENDING, LEASE_PENDING] },
  render: ({ jobs }) => <RefreshedPage answers={[[INVOICE_COMPLETED, LEASE_PENDING]]} initial={jobs} />
});

StatusChange.test(
  "Announces the job and its new status once, not again on later refreshes (AC22)",
  async ({ canvas }) => {
    const region = canvas.getByRole("status");
    await expect(region).toHaveTextContent(/^$/);

    returnToTab();
    await waitFor(() => expect(region).toHaveTextContent("invoice.pdf: Completed"));
    const changes = watchRegion(region);

    await refreshByReturningToTab(2);
    await refreshByReturningToTab(3);
    await expect(await canvas.findByText("Refreshes: 3")).toBeVisible();
    await expect(changes).toHaveLength(0);
    await expect(region).toHaveTextContent("invoice.pdf: Completed");
  }
);

export const UnchangedRefresh = meta.story({
  render: ({ jobs }) => <RefreshedPage answers={[[INVOICE_PENDING]]} initial={jobs} />
});

UnchangedRefresh.test("Announces nothing when a refresh changes no status (AC22)", async ({ canvas }) => {
  const region = canvas.getByRole("status");
  const changes = watchRegion(region);

  await refreshByReturningToTab(1);
  await refreshByReturningToTab(2);

  await expect(await canvas.findByText("Refreshes: 2")).toBeVisible();
  await expect(changes).toHaveLength(0);
  await expect(region).toHaveTextContent(/^$/);
});

export const AllFinishedByRefresh = meta.story({
  args: { jobs: [INVOICE_PENDING, LEASE_PENDING] },
  render: ({ jobs }) => <RefreshedPage answers={[[INVOICE_COMPLETED, LEASE_FAILED]]} initial={jobs} />
});

AllFinishedByRefresh.test(
  "Announces the last changes together, then stops refreshing (AC18, AC22)",
  async ({ canvas }) => {
    const region = canvas.getByRole("status");

    returnToTab();
    await waitFor(() => expect(region).toHaveTextContent("invoice.pdf: Completed. lease.pdf: Failed"));

    /** The window also lets the effect that stops the refreshing run; the text shows up before it does. */
    await waitPastInterval();
    returnToTab();
    await expect(getRouter().refresh).toHaveBeenCalledOnce();
    await expect(canvas.getByRole("status")).toHaveTextContent("invoice.pdf: Completed. lease.pdf: Failed");
  }
);

export const SameTextTwice = meta.story({
  args: { jobs: [FIRST_UNNAMED_PENDING, SECOND_UNNAMED_PENDING] },
  render: ({ jobs }) => (
    <RefreshedPage
      answers={[
        [FIRST_UNNAMED_COMPLETED, SECOND_UNNAMED_PENDING],
        [FIRST_UNNAMED_COMPLETED, SECOND_UNNAMED_COMPLETED]
      ]}
      initial={jobs}
    />
  )
});

SameTextTwice.test("Announces a second change whose text equals the previous one (AC22)", async ({ canvas }) => {
  const region = canvas.getByRole("status");
  returnToTab();
  await waitFor(() => expect(region).toHaveTextContent("No file name: Completed"));
  const changes = watchRegion(region);

  await refreshByReturningToTab(2);

  await waitFor(() => expect(changes.length).toBeGreaterThan(0));
  await expect(region).toHaveTextContent("No file name: Completed");
});

export const AllFinished = meta.story({ args: { jobs: [INVOICE_COMPLETED, LEASE_FAILED] } });

AllFinished.test("Never refreshes and announces nothing when every job is finished (AC18)", async ({ canvas }) => {
  returnToTab();
  await waitPastInterval();

  await expect(getRouter().refresh).not.toHaveBeenCalled();
  await expect(canvas.getByRole("status")).toHaveTextContent(/^$/);
});

export const HiddenTab = meta.story({
  beforeEach: () => defineTabHidden(true)
});

HiddenTab.test("Does not refresh while the tab is hidden and resumes when it is visible (AC18)", async () => {
  await waitPastInterval();
  await expect(getRouter().refresh).not.toHaveBeenCalled();

  setTabHidden(false);

  await expect(getRouter().refresh).toHaveBeenCalledOnce();
  await waitFor(() => expect(getRouter().refresh).toHaveBeenCalledTimes(2), { timeout: 5000 });
});

/** Hands the refresher a new array of the same jobs far more often than every 3 s. */
function RerenderedPage({ initial }: { initial: Jobs }) {
  const [page, setPage] = React.useState({ jobs: initial, renders: 0 });

  React.useEffect(() => {
    const timer = setInterval(() => setPage(({ jobs, renders }) => ({ jobs: [...jobs], renders: renders + 1 })), 500);
    return () => clearInterval(timer);
  }, []);

  return (
    <>
      <p>New arrays: {page.renders}</p>
      <JobListRefresher jobs={page.jobs} />
    </>
  );
}

export const NewArrayEveryRender = meta.story({
  render: ({ jobs }) => <RerenderedPage initial={jobs} />
});

NewArrayEveryRender.test("A new jobs array does not restart the 3 s timer (AC18)", async ({ canvas }) => {
  await waitFor(() => expect(getRouter().refresh).toHaveBeenCalled(), { timeout: 5000 });

  /** At least 5 new arrays came in within the 3 s before the refresh. */
  await expect(Number(canvas.getByText(/^New arrays:/).textContent?.replace(/\D/g, ""))).toBeGreaterThanOrEqual(5);
});

/** Suspends until the server render answers, so the transition that asked for it stays pending. */
function ServerRender({ initial, answer }: { initial: Jobs; answer: Promise<Jobs> | null }) {
  return <JobListRefresher jobs={answer === null ? initial : React.use(answer)} />;
}

/** Answers the pending refresh of `SlowPage`; set by the mocked `router.refresh`. */
let answerSlowRefresh: (jobs: Jobs) => void = () => undefined;

/** Stands for a page whose server render takes longer than 3 s: a refresh commits only when the test answers it. */
function SlowPage({ initial }: { initial: Jobs }) {
  const [answer, setAnswer] = React.useState<Promise<Jobs> | null>(null);

  React.useEffect(() => {
    getRouter().refresh.mockImplementation(() => {
      const { promise, resolve } = Promise.withResolvers<Jobs>();
      answerSlowRefresh = resolve;
      setAnswer(promise);
    });
  }, []);

  return (
    <React.Suspense>
      <ServerRender answer={answer} initial={initial} />
    </React.Suspense>
  );
}

export const SlowRefresh = meta.story({
  args: { jobs: [INVOICE_PENDING, LEASE_PENDING] },
  render: ({ jobs }) => <SlowPage initial={jobs} />
});

SlowRefresh.test(
  "Sends no other refresh while one is pending, on a tick or on tab return (AC18)",
  async ({ canvas }) => {
    returnToTab();
    await waitPastInterval();
    returnToTab();
    await expect(getRouter().refresh).toHaveBeenCalledOnce();

    answerSlowRefresh([INVOICE_COMPLETED, LEASE_PENDING]);

    await waitFor(() => expect(canvas.getByRole("status")).toHaveTextContent("invoice.pdf: Completed"));
    await waitFor(() => expect(getRouter().refresh).toHaveBeenCalledTimes(2), { timeout: 5000 });
  }
);

/** Stands for a page or filter change that keeps the refresher mounted. */
function PagedJobs({ initial, next }: { initial: Jobs; next: Jobs }) {
  const [jobs, setJobs] = React.useState(initial);

  return (
    <>
      <button onClick={() => setJobs(next)} type="button">
        Next page
      </button>
      <JobListRefresher jobs={jobs} />
    </>
  );
}

export const UnfinishedJobOnNextPage = meta.story({
  args: { jobs: [INVOICE_COMPLETED] },
  render: ({ jobs }) => <PagedJobs initial={jobs} next={[LEASE_PENDING]} />
});

UnfinishedJobOnNextPage.test(
  "Starts refreshing when an unfinished job appears, without announcing it (AC18, AC22)",
  async ({ canvas, userEvent }) => {
    await expect(getRouter().refresh).not.toHaveBeenCalled();

    await userEvent.click(canvas.getByRole("button", { name: "Next page" }));

    await waitFor(() => expect(getRouter().refresh).toHaveBeenCalled(), { timeout: 5000 });
    await expect(canvas.getByRole("status")).toHaveTextContent(/^$/);
  }
);
