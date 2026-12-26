import { getExtractionResponseMock } from "@form-lens/api-client/mocks/model";
import { ExtractionStatus } from "@form-lens/api-client/schemas/extraction-status";
import { getRouter } from "@storybook/nextjs-vite/navigation.mock";
import { HttpResponse, http } from "msw";
import type { SetupWorker } from "msw/browser";
import * as React from "react";
import { expect, fn, waitFor } from "storybook/test";
import preview from "~/.storybook/preview";

import { JobListRefresher } from "./job-list-refresher";

type Jobs = React.ComponentProps<typeof JobListRefresher>["jobs"];

const VIEW = "/jobs";

/** Records the id of every lookup of a job that left the page. */
const lookupSpy = fn<(extractionId: string) => void>();

function jobWith(id: number, filename: string | null, status: ExtractionStatus): Jobs[number] {
  return { filename, id: `10000000-0000-4000-8000-00000000000${id}`, status };
}

const INVOICE_PENDING = jobWith(1, "invoice.pdf", ExtractionStatus.enum.pending);
const INVOICE_COMPLETED = jobWith(1, "invoice.pdf", ExtractionStatus.enum.completed);
const LEASE_PENDING = jobWith(2, "lease.pdf", ExtractionStatus.enum.pending);
const LEASE_FAILED = jobWith(2, "lease.pdf", ExtractionStatus.enum.failed);
const LEASE_COMPLETED = jobWith(2, "lease.pdf", ExtractionStatus.enum.completed);
const FIRST_UNNAMED_PENDING = jobWith(3, null, ExtractionStatus.enum.pending);
const FIRST_UNNAMED_COMPLETED = jobWith(3, null, ExtractionStatus.enum.completed);
const SECOND_UNNAMED_PENDING = jobWith(4, null, ExtractionStatus.enum.pending);
const SECOND_UNNAMED_COMPLETED = jobWith(4, null, ExtractionStatus.enum.completed);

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
      <JobListRefresher isFilterUnverified={false} isLoadFailed={false} jobs={page.jobs} viewKey={VIEW} />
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
  args: { isFilterUnverified: false, isLoadFailed: false, jobs: [INVOICE_PENDING], viewKey: VIEW },
  beforeEach: () => {
    getRouter().refresh.mockClear();
    lookupSpy.mockClear();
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
      <JobListRefresher isFilterUnverified={false} isLoadFailed={false} jobs={page.jobs} viewKey={VIEW} />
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
  const jobs = answer === null ? initial : React.use(answer);
  return <JobListRefresher isFilterUnverified={false} isLoadFailed={false} jobs={jobs} viewKey={VIEW} />;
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

type Step = { jobs: Jobs; viewKey?: string; isLoadFailed?: boolean; isFilterUnverified?: boolean };

/**
 * Stands for the renders that keep the refresher mounted (a refresh, another page or filter, a failed load): the button
 * hands it the next of `steps`, without waiting for the 3 s timer.
 */
function SteppedPage({ steps }: { steps: Array<Step> }) {
  const [index, setIndex] = React.useState(0);
  const { jobs, viewKey = VIEW, isLoadFailed = false, isFilterUnverified = false } = steps[index] ?? { jobs: [] };

  return (
    <>
      <button onClick={() => setIndex((current) => current + 1)} type="button">
        Next render
      </button>
      <JobListRefresher
        isFilterUnverified={isFilterUnverified}
        isLoadFailed={isLoadFailed}
        jobs={jobs}
        viewKey={viewKey}
      />
    </>
  );
}

export const UnfinishedJobOnNextPage = meta.story({
  render: () => (
    <SteppedPage steps={[{ jobs: [INVOICE_COMPLETED] }, { jobs: [LEASE_PENDING], viewKey: "/jobs?page=2" }]} />
  )
});

UnfinishedJobOnNextPage.test(
  "Starts refreshing when an unfinished job appears, without announcing it (AC18, AC22)",
  async ({ canvas, userEvent }) => {
    await expect(getRouter().refresh).not.toHaveBeenCalled();

    await userEvent.click(canvas.getByRole("button", { name: "Next render" }));

    await waitFor(() => expect(getRouter().refresh).toHaveBeenCalled(), { timeout: 5000 });
    await expect(canvas.getByRole("status")).toHaveTextContent(/^$/);
  }
);

/** How the Studio route answers the lookup of one job that left the page. */
type LookupAnswer = () => Response | Promise<Response>;

function foundAs(job: Jobs[number]): LookupAnswer {
  return () => HttpResponse.json(getExtractionResponseMock({ filename: job.filename, id: job.id, status: job.status }));
}

function failedWith(status: number): LookupAnswer {
  return () => HttpResponse.json({}, { status });
}

/** Answers the lookups by job id and records each one in `lookupSpy`. */
function answerLookups(msw: SetupWorker, answers: Record<string, LookupAnswer>) {
  msw.use(
    http.get<{ id: string }>("/api/extractions/:id", ({ params }) => {
      lookupSpy(params.id);
      return answers[params.id]?.() ?? HttpResponse.error();
    })
  );
}

/** Answers the lookup held by `heldLookup`; set by the latest one. */
let releaseHeldLookup: () => void = () => undefined;

/** A lookup that gives `answer` only once `releaseHeldLookup` is called. */
function heldLookup(answer: LookupAnswer): LookupAnswer {
  const { promise, resolve } = Promise.withResolvers<void>();
  releaseHeldLookup = () => resolve();
  return async () => {
    await promise;
    return answer();
  };
}

function occurrences(element: HTMLElement, text: string) {
  return (element.textContent ?? "").split(text).length - 1;
}

export const JobLeftWithNewStatus = meta.story({
  args: { jobs: [INVOICE_PENDING, LEASE_PENDING] },
  beforeEach: ({ msw }) => answerLookups(msw, { [INVOICE_PENDING.id]: foundAs(INVOICE_COMPLETED) }),
  render: ({ jobs }) => <RefreshedPage answers={[[LEASE_PENDING]]} initial={jobs} />
});

JobLeftWithNewStatus.test(
  "Announces the new status of a job that left the page once, not again on later refreshes (AC22)",
  async ({ canvas }) => {
    const region = canvas.getByRole("status");

    returnToTab();
    await waitFor(() => expect(region).toHaveTextContent("invoice.pdf: Completed"));
    await refreshByReturningToTab(2);
    await refreshByReturningToTab(3);

    await expect(await canvas.findByText("Refreshes: 3")).toBeVisible();
    await expect(occurrences(region, "invoice.pdf: Completed")).toBe(1);
    await expect(lookupSpy).toHaveBeenCalledOnce();
  }
);

export const LastJobLeft = meta.story({
  beforeEach: ({ msw }) => answerLookups(msw, { [INVOICE_PENDING.id]: foundAs(INVOICE_COMPLETED) }),
  render: ({ jobs }) => <RefreshedPage answers={[[]]} initial={jobs} />
});

LastJobLeft.test("Announces the job that left an empty list behind (AC22)", async ({ canvas }) => {
  returnToTab();

  await waitFor(() => expect(canvas.getByRole("status")).toHaveTextContent("invoice.pdf: Completed"));
});

export const SlowLookup = meta.story({
  args: { jobs: [INVOICE_PENDING, LEASE_PENDING] },
  beforeEach: ({ msw }) => answerLookups(msw, { [INVOICE_PENDING.id]: heldLookup(foundAs(INVOICE_COMPLETED)) }),
  render: ({ jobs }) => <RefreshedPage answers={[[LEASE_PENDING]]} initial={jobs} />
});

SlowLookup.test("Announces a lookup that answers after the next refresh (AC22)", async ({ canvas }) => {
  returnToTab();
  await refreshByReturningToTab(2);
  await expect(await canvas.findByText("Refreshes: 2")).toBeVisible();

  await waitFor(() => expect(lookupSpy).toHaveBeenCalledOnce());
  await expect(canvas.getByRole("status")).toHaveTextContent(/^$/);
  releaseHeldLookup();

  await waitFor(() => expect(canvas.getByRole("status")).toHaveTextContent("invoice.pdf: Completed"));
});

export const JobsLeftWithSameAndNewStatus = meta.story({
  args: { jobs: [INVOICE_PENDING, LEASE_PENDING] },
  beforeEach: ({ msw }) =>
    answerLookups(msw, {
      [INVOICE_PENDING.id]: foundAs(INVOICE_PENDING),
      [LEASE_PENDING.id]: foundAs(LEASE_FAILED)
    }),
  render: ({ jobs }) => <RefreshedPage answers={[[]]} initial={jobs} />
});

JobsLeftWithSameAndNewStatus.test(
  "Says nothing about a job that was only pushed off the page (AC22)",
  async ({ canvas }) => {
    const region = canvas.getByRole("status");

    returnToTab();

    await waitFor(() => expect(region).toHaveTextContent("lease.pdf: Failed"));
    await expect(region).not.toHaveTextContent("invoice.pdf");
  }
);

export const JobsThatCannotBeLookedUp = meta.story({
  args: { jobs: [INVOICE_PENDING, LEASE_PENDING, FIRST_UNNAMED_PENDING, SECOND_UNNAMED_PENDING] },
  beforeEach: ({ msw }) =>
    answerLookups(msw, {
      [FIRST_UNNAMED_PENDING.id]: () => HttpResponse.error(),
      [INVOICE_PENDING.id]: failedWith(404),
      [LEASE_PENDING.id]: failedWith(502),
      /** A 200 whose body is not an extraction. */
      [SECOND_UNNAMED_PENDING.id]: () => HttpResponse.json({ status: ExtractionStatus.enum.completed })
    }),
  render: ({ jobs }) => <RefreshedPage answers={[[]]} initial={jobs} />
});

JobsThatCannotBeLookedUp.test(
  "Says a job left the list, with no status, on 404, 502, a network error and an unreadable 200 (AC22)",
  async ({ canvas }) => {
    returnToTab();

    await waitFor(() =>
      expect(canvas.getByRole("status").textContent).toBe(
        [
          "invoice.pdf: No longer in this list",
          "lease.pdf: No longer in this list",
          "No file name: No longer in this list",
          "No file name: No longer in this list"
        ].join(". ")
      )
    );
  }
);

export const ChangeAndDeparture = meta.story({
  args: { jobs: [INVOICE_PENDING, LEASE_PENDING] },
  beforeEach: ({ msw }) => answerLookups(msw, { [INVOICE_PENDING.id]: foundAs(INVOICE_COMPLETED) }),
  render: ({ jobs }) => <RefreshedPage answers={[[LEASE_FAILED]]} initial={jobs} />
});

ChangeAndDeparture.test(
  "Keeps the change on the page when the job that left is announced (AC22)",
  async ({ canvas }) => {
    const region = canvas.getByRole("status");

    returnToTab();

    await waitFor(() =>
      expect([...region.children].map((child) => child.textContent)).toEqual([
        "lease.pdf: Failed",
        "invoice.pdf: Completed"
      ])
    );
  }
);

export const FinishedJobLeft = meta.story({
  beforeEach: ({ msw }) => answerLookups(msw, {}),
  render: () => (
    <SteppedPage
      steps={[{ jobs: [INVOICE_COMPLETED, LEASE_PENDING] }, { jobs: [LEASE_PENDING] }, { jobs: [LEASE_FAILED] }]}
    />
  )
});

FinishedJobLeft.test("Says nothing about a finished job that expired (AC22)", async ({ canvas, userEvent }) => {
  const button = canvas.getByRole("button", { name: "Next render" });

  await userEvent.click(button);
  await userEvent.click(button);

  await expect(canvas.getByRole("status").textContent).toBe("lease.pdf: Failed");
  await expect(lookupSpy).not.toHaveBeenCalled();
});

export const ViewChange = meta.story({
  beforeEach: ({ msw }) => answerLookups(msw, {}),
  render: () => (
    <SteppedPage
      steps={[
        { jobs: [INVOICE_PENDING, LEASE_PENDING] },
        { jobs: [LEASE_FAILED], viewKey: "/jobs?page=2" },
        { jobs: [LEASE_COMPLETED], viewKey: "/jobs?page=2" }
      ]}
    />
  )
});

ViewChange.test(
  "Announces nothing for another page or filter, then compares within it (AC22)",
  async ({ canvas, userEvent }) => {
    const region = canvas.getByRole("status");
    const button = canvas.getByRole("button", { name: "Next render" });

    await userEvent.click(button);
    await expect(region).toHaveTextContent(/^$/);
    await userEvent.click(button);

    await expect(region.textContent).toBe("lease.pdf: Completed");
    await expect(lookupSpy).not.toHaveBeenCalled();
  }
);

export const ViewChangeDuringLookup = meta.story({
  beforeEach: ({ msw }) => answerLookups(msw, { [INVOICE_PENDING.id]: heldLookup(foundAs(INVOICE_COMPLETED)) }),
  render: () => (
    <SteppedPage steps={[{ jobs: [INVOICE_PENDING] }, { jobs: [] }, { jobs: [], viewKey: "/jobs?status=failed" }]} />
  )
});

ViewChangeDuringLookup.test(
  "Drops a lookup that answers after the page or filter changed (AC22)",
  async ({ canvas, userEvent }) => {
    const button = canvas.getByRole("button", { name: "Next render" });
    await userEvent.click(button);
    await waitFor(() => expect(lookupSpy).toHaveBeenCalledOnce());
    await userEvent.click(button);

    releaseHeldLookup();
    await waitPastInterval();

    await expect(canvas.getByRole("status")).toHaveTextContent(/^$/);
  }
);

export const FailedLoad = meta.story({
  beforeEach: ({ msw }) => answerLookups(msw, { [INVOICE_PENDING.id]: foundAs(INVOICE_COMPLETED) }),
  render: () => (
    <SteppedPage
      steps={[{ jobs: [INVOICE_PENDING, LEASE_PENDING] }, { isLoadFailed: true, jobs: [] }, { jobs: [LEASE_PENDING] }]}
    />
  )
});

FailedLoad.test(
  "Says nothing on a failed load and compares the next one with the last good one (AC22)",
  async ({ canvas, userEvent }) => {
    const region = canvas.getByRole("status");
    const button = canvas.getByRole("button", { name: "Next render" });

    await userEvent.click(button);
    await expect(region).toHaveTextContent(/^$/);
    await expect(lookupSpy).not.toHaveBeenCalled();
    await userEvent.click(button);

    await waitFor(() => expect(region).toHaveTextContent("invoice.pdf: Completed"));
    await expect(lookupSpy).toHaveBeenCalledOnce();
  }
);

const FAILED_LOAD: Step = { isLoadFailed: true, jobs: [] };

/** Hands the refresher every later step, then forgets the refreshes sent on the way. */
async function renderSteps(button: HTMLElement, count: number, click: (element: HTMLElement) => Promise<void>) {
  for (let step = 0; step < count; step += 1) {
    await click(button);
  }
  getRouter().refresh.mockClear();
}

export const FailedLoadsWithUnfinishedJob = meta.story({
  render: () => <SteppedPage steps={[{ jobs: [INVOICE_PENDING] }, FAILED_LOAD, FAILED_LOAD]} />
});

FailedLoadsWithUnfinishedJob.test(
  "Keeps refreshing through failed loads while the last good one had an unfinished job (AC17, AC18)",
  async ({ canvas, userEvent }) => {
    await renderSteps(canvas.getByRole("button", { name: "Next render" }), 2, userEvent.click);

    await waitFor(() => expect(getRouter().refresh).toHaveBeenCalled(), { timeout: 5000 });
  }
);

export const FailedLoadAfterAllFinished = meta.story({
  render: () => <SteppedPage steps={[{ jobs: [INVOICE_COMPLETED] }, FAILED_LOAD]} />
});

FailedLoadAfterAllFinished.test(
  "Does not refresh a failed load after every job had finished (AC18)",
  async ({ canvas, userEvent }) => {
    await renderSteps(canvas.getByRole("button", { name: "Next render" }), 1, userEvent.click);

    returnToTab();
    await waitPastInterval();

    await expect(getRouter().refresh).not.toHaveBeenCalled();
  }
);

export const FailedFirstLoad = meta.story({ args: { isLoadFailed: true, jobs: [] } });

FailedFirstLoad.test("Does not refresh when the first load failed (AC18)", async () => {
  returnToTab();
  await waitPastInterval();

  await expect(getRouter().refresh).not.toHaveBeenCalled();
});

export const StatusChangeAcrossFailedLoads = meta.story({
  render: () => (
    <SteppedPage
      steps={[
        { jobs: [INVOICE_PENDING] },
        FAILED_LOAD,
        FAILED_LOAD,
        { jobs: [INVOICE_COMPLETED] },
        { jobs: [INVOICE_COMPLETED] }
      ]}
    />
  )
});

StatusChangeAcrossFailedLoads.test(
  "Announces once a status that changed while loads were failing (AC22)",
  async ({ canvas, userEvent }) => {
    const button = canvas.getByRole("button", { name: "Next render" });
    const region = canvas.getByRole("status");

    await userEvent.click(button);
    await userEvent.click(button);
    await expect(region).toHaveTextContent(/^$/);
    await userEvent.click(button);
    await userEvent.click(button);

    await expect(region.textContent).toBe("invoice.pdf: Completed");
  }
);

/**
 * Stands for the page through an outage with nothing but refreshes: each `router.refresh()` brings the next of
 * `answers` (the last one repeats), failed or not. "Change the view" is a client navigation that fails to load.
 */
function OutagePage({ initial, answers }: { initial: Jobs; answers: Array<Step> }) {
  const [page, setPage] = React.useState<{ step: Step; refreshes: number }>({ refreshes: 0, step: { jobs: initial } });
  const { jobs, viewKey = VIEW, isLoadFailed = false, isFilterUnverified = false } = page.step;

  React.useEffect(() => {
    getRouter().refresh.mockImplementation(() =>
      setPage(({ step, refreshes }) => {
        const next = answers[Math.min(refreshes, answers.length - 1)] ?? step;
        return { refreshes: refreshes + 1, step: { viewKey: step.viewKey, ...next, jobs: [...next.jobs] } };
      })
    );
  }, [answers]);

  return (
    <>
      <button
        onClick={() =>
          setPage(({ refreshes }) => ({ refreshes, step: { isLoadFailed: true, jobs: [], viewKey: "/jobs?page=2" } }))
        }
        type="button"
      >
        Change the view
      </button>
      <p>Refreshes: {page.refreshes}</p>
      <p>Jobs: {jobs.length}</p>
      <JobListRefresher
        isFilterUnverified={isFilterUnverified}
        isLoadFailed={isLoadFailed}
        jobs={jobs}
        viewKey={viewKey}
      />
    </>
  );
}

/**
 * The URL names a deleted form: the list shows all jobs while the lookup answers 404, and filters by the form while the
 * lookup fails, which leaves `filtered` on the page.
 */
function unverifiedOutage(all: Jobs, filtered: Jobs): Array<Step> {
  const unverified = { isFilterUnverified: true, jobs: filtered };
  return [unverified, unverified, { jobs: all }];
}

export const UnverifiedFilterWithNoJobs = meta.story({
  beforeEach: ({ msw }) => answerLookups(msw, { [INVOICE_PENDING.id]: foundAs(INVOICE_PENDING) }),
  render: () => <OutagePage answers={unverifiedOutage([INVOICE_PENDING], [])} initial={[INVOICE_PENDING]} />
});

UnverifiedFilterWithNoJobs.test(
  "Keeps refreshing while an unverified filter shows no jobs, until all jobs are back (AC18)",
  async ({ canvas }) => {
    await refreshByReturningToTab(1);
    await expect(await canvas.findByText("Jobs: 0")).toBeVisible();
    await refreshByReturningToTab(2);
    await refreshByReturningToTab(3);

    await expect(await canvas.findByText("Jobs: 1")).toBeVisible();
    await expect(canvas.getByRole("status")).toHaveTextContent(/^$/);
  }
);

export const UnverifiedFilterWithFinishedJobs = meta.story({
  beforeEach: ({ msw }) => answerLookups(msw, { [INVOICE_PENDING.id]: foundAs(INVOICE_PENDING) }),
  render: () => (
    <OutagePage
      answers={unverifiedOutage([INVOICE_PENDING, LEASE_COMPLETED], [LEASE_COMPLETED])}
      initial={[INVOICE_PENDING, LEASE_COMPLETED]}
    />
  )
});

UnverifiedFilterWithFinishedJobs.test(
  "Keeps refreshing while an unverified filter shows only finished jobs, until all jobs are back (AC18)",
  async ({ canvas }) => {
    await refreshByReturningToTab(1);
    await expect(await canvas.findByText("Jobs: 1")).toBeVisible();
    await refreshByReturningToTab(2);
    await refreshByReturningToTab(3);

    await expect(await canvas.findByText("Jobs: 2")).toBeVisible();
    await expect(canvas.getByRole("status")).toHaveTextContent(/^$/);
  }
);

export const UnverifiedFilterAfterAllFinished = meta.story({
  render: () => (
    <SteppedPage steps={[{ jobs: [INVOICE_COMPLETED] }, { isFilterUnverified: true, jobs: [LEASE_COMPLETED] }]} />
  )
});

UnverifiedFilterAfterAllFinished.test(
  "Does not refresh an unverified filter after every job had finished (AC18)",
  async ({ canvas, userEvent }) => {
    await renderSteps(canvas.getByRole("button", { name: "Next render" }), 1, userEvent.click);

    returnToTab();
    await waitPastInterval();

    await expect(getRouter().refresh).not.toHaveBeenCalled();
  }
);

export const FailedLoadAfterUnverifiedUnfinishedJob = meta.story({
  render: () => <SteppedPage steps={[{ isFilterUnverified: true, jobs: [INVOICE_PENDING] }, FAILED_LOAD]} />
});

FailedLoadAfterUnverifiedUnfinishedJob.test(
  "Keeps refreshing a failed load after an unverified one with an unfinished job (AC17, AC18)",
  async ({ canvas, userEvent }) => {
    await renderSteps(canvas.getByRole("button", { name: "Next render" }), 1, userEvent.click);

    await waitFor(() => expect(getRouter().refresh).toHaveBeenCalled(), { timeout: 5000 });
  }
);

export const RecoveryByRefreshAlone = meta.story({
  render: () => (
    <OutagePage
      answers={[FAILED_LOAD, FAILED_LOAD, { jobs: [INVOICE_COMPLETED, LEASE_PENDING] }]}
      initial={[INVOICE_PENDING, LEASE_PENDING]}
    />
  )
});

RecoveryByRefreshAlone.test(
  "Recovers by its own refreshes, announces the change once and keeps refreshing (AC17, AC18, AC22)",
  async ({ canvas }) => {
    const region = canvas.getByRole("status");

    await refreshByReturningToTab(1);
    await refreshByReturningToTab(2);
    await expect(await canvas.findByText("Refreshes: 2")).toBeVisible();
    await expect(region).toHaveTextContent(/^$/);

    await refreshByReturningToTab(3);
    await waitFor(() => expect(region.textContent).toBe("invoice.pdf: Completed"));
    await refreshByReturningToTab(4);

    await expect(await canvas.findByText("Refreshes: 4")).toBeVisible();
    await expect(region.textContent).toBe("invoice.pdf: Completed");
  }
);

export const RecoveryWithEveryJobFinished = meta.story({
  render: () => <OutagePage answers={[FAILED_LOAD, { jobs: [INVOICE_COMPLETED] }]} initial={[INVOICE_PENDING]} />
});

RecoveryWithEveryJobFinished.test(
  "Stops refreshing when the recovered list has no unfinished job (AC18)",
  async ({ canvas }) => {
    await refreshByReturningToTab(1);
    await refreshByReturningToTab(2);
    await waitFor(() => expect(canvas.getByRole("status")).toHaveTextContent("invoice.pdf: Completed"));

    await waitPastInterval();
    returnToTab();

    await expect(getRouter().refresh).toHaveBeenCalledTimes(2);
  }
);

export const TabHiddenDuringOutage = meta.story({
  render: () => <OutagePage answers={[FAILED_LOAD]} initial={[INVOICE_PENDING]} />
});

TabHiddenDuringOutage.test(
  "Does not refresh a failed list while the tab is hidden and does at once on return (AC18)",
  async ({ canvas }) => {
    await refreshByReturningToTab(1);
    await expect(await canvas.findByText("Refreshes: 1")).toBeVisible();

    setTabHidden(true);
    await waitPastInterval();
    await expect(getRouter().refresh).toHaveBeenCalledOnce();
    setTabHidden(false);

    await expect(getRouter().refresh).toHaveBeenCalledTimes(2);
  }
);

export const NavigationDuringOutage = meta.story({
  render: () => (
    <OutagePage
      answers={[FAILED_LOAD, FAILED_LOAD, { jobs: [LEASE_PENDING] }, { jobs: [LEASE_FAILED] }]}
      initial={[INVOICE_PENDING]}
    />
  )
});

NavigationDuringOutage.test(
  "Keeps refreshing another view that failed to load, recovers silently and announces its later changes (AC18, AC22)",
  async ({ canvas, userEvent }) => {
    const region = canvas.getByRole("status");
    await refreshByReturningToTab(1);
    await userEvent.click(canvas.getByRole("button", { name: "Change the view" }));

    await refreshByReturningToTab(2);
    await refreshByReturningToTab(3);
    await expect(await canvas.findByText("Refreshes: 3")).toBeVisible();
    await expect(region).toHaveTextContent(/^$/);
    await refreshByReturningToTab(4);

    await waitFor(() => expect(region.textContent).toBe("lease.pdf: Failed"));
  }
);

export const FailedLoadAfterJobsStarted = meta.story({
  render: () => <SteppedPage steps={[{ jobs: [INVOICE_COMPLETED] }, { jobs: [LEASE_PENDING] }, FAILED_LOAD]} />
});

FailedLoadAfterJobsStarted.test(
  "Refreshes a failed load when the last good one, not the first, had an unfinished job (AC18)",
  async ({ canvas, userEvent }) => {
    await renderSteps(canvas.getByRole("button", { name: "Next render" }), 2, userEvent.click);

    returnToTab();

    await expect(getRouter().refresh).toHaveBeenCalledOnce();
  }
);

export const FailedLoadAfterJobsFinished = meta.story({
  render: () => <SteppedPage steps={[{ jobs: [INVOICE_PENDING] }, { jobs: [INVOICE_COMPLETED] }, FAILED_LOAD]} />
});

FailedLoadAfterJobsFinished.test(
  "Does not refresh a failed load when the last good one, unlike the first, had every job finished (AC18)",
  async ({ canvas, userEvent }) => {
    await renderSteps(canvas.getByRole("button", { name: "Next render" }), 2, userEvent.click);

    returnToTab();
    await waitPastInterval();

    await expect(getRouter().refresh).not.toHaveBeenCalled();
  }
);

/** The invoice is pushed off the page and comes back, while the lookup of its departure is still unanswered. */
const PUSHED_OFF_AND_BACK: Array<Step> = [
  { jobs: [INVOICE_PENDING, LEASE_PENDING] },
  { jobs: [LEASE_PENDING] },
  { jobs: [INVOICE_PENDING, LEASE_PENDING] }
];

/** Waits for the lookup to be sent, before a later render gives a refresher a reason to abort it. */
function waitForLookup() {
  return waitFor(() => expect(lookupSpy).toHaveBeenCalled());
}

/**
 * Lets the held lookups answer and gives their announcements time to show up. The window is fixed because a correct
 * refresher may say nothing here, and a second, wrong announcement may come after the first.
 */
async function answerHeldLookups() {
  releaseHeldLookup();
  await waitPastInterval();
}

export const JobLeftTwiceDuringLookup = meta.story({
  beforeEach: ({ msw }) => answerLookups(msw, { [INVOICE_PENDING.id]: heldLookup(foundAs(INVOICE_COMPLETED)) }),
  render: () => <SteppedPage steps={[...PUSHED_OFF_AND_BACK, { jobs: [LEASE_PENDING] }]} />
});

JobLeftTwiceDuringLookup.test(
  "Announces once a job that left, came back and left again before its lookup answered (AC22)",
  async ({ canvas, userEvent }) => {
    const button = canvas.getByRole("button", { name: "Next render" });
    await userEvent.click(button);
    await waitForLookup();
    await userEvent.click(button);
    await userEvent.click(button);

    await answerHeldLookups();

    await expect(occurrences(canvas.getByRole("status"), "invoice.pdf: Completed")).toBe(1);
  }
);

export const JobBackBeforeListShowsNewStatus = meta.story({
  beforeEach: ({ msw }) => answerLookups(msw, { [INVOICE_PENDING.id]: heldLookup(foundAs(INVOICE_COMPLETED)) }),
  render: () => <SteppedPage steps={[...PUSHED_OFF_AND_BACK, { jobs: [INVOICE_COMPLETED, LEASE_PENDING] }]} />
});

JobBackBeforeListShowsNewStatus.test(
  "Announces once a status that the late lookup and then the list both report (AC22)",
  async ({ canvas, userEvent }) => {
    const button = canvas.getByRole("button", { name: "Next render" });
    await userEvent.click(button);
    await waitForLookup();
    await userEvent.click(button);
    await answerHeldLookups();

    await userEvent.click(button);

    await expect(occurrences(canvas.getByRole("status"), "invoice.pdf: Completed")).toBe(1);
  }
);

export const StaleLookupAfterChangeOnPage = meta.story({
  beforeEach: ({ msw }) =>
    answerLookups(msw, {
      [INVOICE_PENDING.id]: heldLookup(foundAs(jobWith(1, "invoice.pdf", ExtractionStatus.enum.running)))
    }),
  render: () => <SteppedPage steps={[...PUSHED_OFF_AND_BACK, { jobs: [INVOICE_COMPLETED, LEASE_PENDING] }]} />
});

StaleLookupAfterChangeOnPage.test(
  "Says nothing of an older status after the list showed a newer one (AC22)",
  async ({ canvas, userEvent }) => {
    const region = canvas.getByRole("status");
    const button = canvas.getByRole("button", { name: "Next render" });
    await userEvent.click(button);
    await waitForLookup();
    await userEvent.click(button);
    await userEvent.click(button);
    await expect(region.textContent).toBe("invoice.pdf: Completed");

    await answerHeldLookups();

    await expect(region.textContent).toBe("invoice.pdf: Completed");
  }
);

export const JobBackBeforeFailedLookup = meta.story({
  beforeEach: ({ msw }) => answerLookups(msw, { [INVOICE_PENDING.id]: heldLookup(failedWith(502)) }),
  render: () => <SteppedPage steps={PUSHED_OFF_AND_BACK} />
});

JobBackBeforeFailedLookup.test(
  "Does not say a job left the list when it is back before its lookup failed (AC22)",
  async ({ canvas, userEvent }) => {
    const button = canvas.getByRole("button", { name: "Next render" });
    await userEvent.click(button);
    await waitForLookup();
    await userEvent.click(button);

    await answerHeldLookups();

    await expect(canvas.getByRole("status")).not.toHaveTextContent("No longer in this list");
  }
);

/** The button mounts a new refresher in place of the one on screen, as leaving the Jobs page and coming back does. */
function RemountedPage() {
  const [visit, setVisit] = React.useState(0);

  return (
    <>
      <button onClick={() => setVisit((current) => current + 1)} type="button">
        Visit again
      </button>
      <SteppedPage key={visit} steps={[{ jobs: [INVOICE_PENDING] }, { jobs: [] }]} />
    </>
  );
}

export const LeftPageDuringLookup = meta.story({
  beforeEach: ({ msw }) => answerLookups(msw, { [INVOICE_PENDING.id]: heldLookup(foundAs(INVOICE_COMPLETED)) }),
  render: () => <RemountedPage />
});

LeftPageDuringLookup.test(
  "Says nothing on the next visit about a lookup sent before the page was left (AC22)",
  async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Next render" }));
    await waitForLookup();
    await userEvent.click(canvas.getByRole("button", { name: "Visit again" }));

    await answerHeldLookups();

    await expect(canvas.getByRole("status")).toHaveTextContent(/^$/);
  }
);

export const BackToViewAfterFailedOne = meta.story({
  beforeEach: ({ msw }) => answerLookups(msw, {}),
  render: () => (
    <SteppedPage
      steps={[
        { jobs: [INVOICE_PENDING, LEASE_PENDING] },
        { isLoadFailed: true, jobs: [], viewKey: "/jobs?page=2" },
        { jobs: [INVOICE_COMPLETED, LEASE_PENDING] }
      ]}
    />
  )
});

/** Stricter reading of "silent when the user changed filter, sort or page": the failed view was such a change. */
BackToViewAfterFailedOne.test(
  "Announces nothing when the user comes back from another page that failed to load (AC22)",
  async ({ canvas, userEvent }) => {
    const button = canvas.getByRole("button", { name: "Next render" });

    await userEvent.click(button);
    await userEvent.click(button);

    await expect(canvas.getByRole("status")).toHaveTextContent(/^$/);
  }
);

export const BackToViewDuringLookup = meta.story({
  beforeEach: ({ msw }) => answerLookups(msw, { [INVOICE_PENDING.id]: heldLookup(foundAs(INVOICE_COMPLETED)) }),
  render: () => (
    <SteppedPage
      steps={[
        { jobs: [INVOICE_PENDING] },
        { jobs: [] },
        { jobs: [LEASE_PENDING], viewKey: "/jobs?page=2" },
        { jobs: [] }
      ]}
    />
  )
});

BackToViewDuringLookup.test(
  "Says nothing of a lookup sent before the user went to another page and back (AC22)",
  async ({ canvas, userEvent }) => {
    const button = canvas.getByRole("button", { name: "Next render" });
    await userEvent.click(button);
    await waitForLookup();
    await userEvent.click(button);
    await userEvent.click(button);

    await answerHeldLookups();

    await expect(canvas.getByRole("status")).toHaveTextContent(/^$/);
  }
);

export const JobBackWithNewStatusDuringLookup = meta.story({
  beforeEach: ({ msw }) => answerLookups(msw, { [INVOICE_PENDING.id]: heldLookup(foundAs(INVOICE_COMPLETED)) }),
  render: () => (
    <SteppedPage
      steps={[
        { jobs: [INVOICE_PENDING, LEASE_PENDING] },
        { jobs: [LEASE_PENDING] },
        { jobs: [INVOICE_COMPLETED, LEASE_PENDING] }
      ]}
    />
  )
});

JobBackWithNewStatusDuringLookup.test(
  "Announces once a job that is back with a new status before its lookup answered (AC22)",
  async ({ canvas, userEvent }) => {
    const button = canvas.getByRole("button", { name: "Next render" });
    await userEvent.click(button);
    await waitForLookup();
    await userEvent.click(button);
    await expect(canvas.getByRole("status").textContent).toBe("invoice.pdf: Completed");

    await answerHeldLookups();

    await expect(canvas.getByRole("status").textContent).toBe("invoice.pdf: Completed");
  }
);

export const JobLeftInStrictMode = meta.story({
  beforeEach: ({ msw }) => answerLookups(msw, { [INVOICE_PENDING.id]: foundAs(INVOICE_COMPLETED) }),
  render: () => (
    <React.StrictMode>
      <SteppedPage steps={[{ jobs: [INVOICE_PENDING] }, { jobs: [] }]} />
    </React.StrictMode>
  )
});

JobLeftInStrictMode.test(
  "Looks up and announces a departure once when effects run twice (AC22)",
  async ({ canvas, userEvent }) => {
    const region = canvas.getByRole("status");

    await userEvent.click(canvas.getByRole("button", { name: "Next render" }));

    await waitFor(() => expect(region.textContent).toBe("invoice.pdf: Completed"));
    await expect(lookupSpy).toHaveBeenCalledOnce();
  }
);
