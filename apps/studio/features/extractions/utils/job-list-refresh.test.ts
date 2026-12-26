import { getExtractionResponseMock } from "@form-lens/api-client/mocks/model";
import { ExtractionStatus } from "@form-lens/api-client/schemas/extraction-status";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import {
  findDepartedJobs,
  findStatusChanges,
  hasUnfinishedJob,
  type RefreshedJob,
  startJobListRefresh
} from "./job-list-refresh";

const INTERVAL_MS = 3000;

function jobWith(id: string, status: ExtractionStatus): RefreshedJob {
  return getExtractionResponseMock({ filename: `${id}.pdf`, id, status });
}

class FakeDocument extends EventTarget {
  hidden = false;

  setHidden(isHidden: boolean) {
    this.hidden = isHidden;
    this.dispatchEvent(new Event("visibilitychange"));
  }
}

function setup({
  statuses = [ExtractionStatus.enum.pending],
  isHidden = false
}: {
  statuses?: Array<ExtractionStatus>;
  isHidden?: boolean;
} = {}) {
  const visibility = new FakeDocument();
  visibility.hidden = isHidden;
  const onRefresh = vi.fn<() => void>();
  const server = { isPending: false };
  const stop = startJobListRefresh({
    hasUnfinished: hasUnfinishedJob(statuses.map((status, index) => jobWith(`job-${index}`, status))),
    isPending: () => server.isPending,
    onRefresh,
    visibility: visibility as unknown as Document
  });
  return { onRefresh, server, stop, visibility };
}

describe("hasUnfinishedJob", () => {
  test.each([ExtractionStatus.enum.pending, ExtractionStatus.enum.running])(
    "is true when one job among finished ones is %s",
    (status) => {
      const jobs = [jobWith("a", ExtractionStatus.enum.completed), jobWith("b", status)];

      expect(hasUnfinishedJob(jobs)).toBe(true);
    }
  );

  test("is false when every job is completed, failed or cancelled", () => {
    const jobs = [
      jobWith("a", ExtractionStatus.enum.completed),
      jobWith("b", ExtractionStatus.enum.failed),
      jobWith("c", ExtractionStatus.enum.cancelled)
    ];

    expect(hasUnfinishedJob(jobs)).toBe(false);
  });

  test("is false for an empty page", () => {
    expect(hasUnfinishedJob([])).toBe(false);
  });
});

describe("startJobListRefresh", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  test("refreshes every 3 s, not on start, while a job is unfinished (AC18)", () => {
    const { onRefresh, stop } = setup();

    vi.advanceTimersByTime(INTERVAL_MS - 1);
    expect(onRefresh).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(onRefresh).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(INTERVAL_MS * 2);
    expect(onRefresh).toHaveBeenCalledTimes(3);
    stop();
  });

  test("never refreshes when every job is finished, not even when the tab comes back (AC18)", () => {
    const { onRefresh, visibility } = setup({
      statuses: [ExtractionStatus.enum.completed, ExtractionStatus.enum.failed]
    });

    vi.advanceTimersByTime(INTERVAL_MS * 10);
    visibility.setHidden(true);
    visibility.setHidden(false);
    vi.advanceTimersByTime(INTERVAL_MS * 10);

    expect(onRefresh).not.toHaveBeenCalled();
  });

  test("does not refresh while the tab is hidden, however long (AC18)", () => {
    const { onRefresh, visibility, stop } = setup();

    visibility.setHidden(true);
    vi.advanceTimersByTime(60 * 60 * 1000);

    expect(onRefresh).not.toHaveBeenCalled();
    stop();
  });

  test("refreshes once at once when the tab is visible again, then every 3 s (AC18)", () => {
    const { onRefresh, visibility, stop } = setup();
    visibility.setHidden(true);
    vi.advanceTimersByTime(INTERVAL_MS * 5);

    visibility.setHidden(false);
    expect(onRefresh).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(INTERVAL_MS - 1);
    expect(onRefresh).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1);
    expect(onRefresh).toHaveBeenCalledTimes(2);
    stop();
  });

  test("sends nothing in a tab that starts hidden until it is visible", () => {
    const { onRefresh, visibility, stop } = setup({ isHidden: true });

    vi.advanceTimersByTime(INTERVAL_MS * 10);
    expect(onRefresh).not.toHaveBeenCalled();
    visibility.setHidden(false);
    expect(onRefresh).toHaveBeenCalledTimes(1);
    stop();
  });

  test("keeps one timer when the tab reports visible twice", () => {
    const { onRefresh, visibility, stop } = setup();

    visibility.setHidden(false);
    visibility.setHidden(false);
    onRefresh.mockClear();
    vi.advanceTimersByTime(INTERVAL_MS);

    expect(onRefresh).toHaveBeenCalledTimes(1);
    stop();
  });

  test("sends no refresh on a tick while one is pending, and the next tick after it ends does (AC18)", () => {
    const { onRefresh, server, stop } = setup();
    server.isPending = true;

    vi.advanceTimersByTime(INTERVAL_MS * 3);
    expect(onRefresh).not.toHaveBeenCalled();

    server.isPending = false;
    vi.advanceTimersByTime(INTERVAL_MS);
    expect(onRefresh).toHaveBeenCalledTimes(1);
    stop();
  });

  test("sends no refresh on tab return while one is pending, and keeps the 3 s ticks (AC18)", () => {
    const { onRefresh, server, stop, visibility } = setup();
    server.isPending = true;

    visibility.setHidden(true);
    visibility.setHidden(false);
    expect(onRefresh).not.toHaveBeenCalled();

    server.isPending = false;
    vi.advanceTimersByTime(INTERVAL_MS);
    expect(onRefresh).toHaveBeenCalledTimes(1);
    stop();
  });

  test("stop() ends the refreshes and ignores later tab changes", () => {
    const { onRefresh, visibility, stop } = setup();

    stop();
    visibility.setHidden(true);
    visibility.setHidden(false);
    vi.advanceTimersByTime(INTERVAL_MS * 10);

    expect(onRefresh).not.toHaveBeenCalled();
  });
});

describe("findStatusChanges", () => {
  test("returns every job whose status differs, with its new status (AC22)", () => {
    const previous = [
      jobWith("a", ExtractionStatus.enum.pending),
      jobWith("b", ExtractionStatus.enum.running),
      jobWith("c", ExtractionStatus.enum.pending)
    ];
    const current = [
      jobWith("c", ExtractionStatus.enum.pending),
      jobWith("b", ExtractionStatus.enum.failed),
      jobWith("a", ExtractionStatus.enum.running)
    ];

    const changes = findStatusChanges(previous, current);

    expect(changes.map(({ id, status }) => ({ id, status }))).toEqual([
      { id: "b", status: ExtractionStatus.enum.failed },
      { id: "a", status: ExtractionStatus.enum.running }
    ]);
  });

  test("returns nothing for a refresh that changed no status (AC22)", () => {
    const previous = [jobWith("a", ExtractionStatus.enum.pending)];
    const current = [jobWith("a", ExtractionStatus.enum.pending)];

    expect(findStatusChanges(previous, current)).toEqual([]);
  });

  test("compares only the jobs that are on both pages", () => {
    const previous = [jobWith("gone", ExtractionStatus.enum.running)];
    const current = [jobWith("new", ExtractionStatus.enum.completed)];

    expect(findStatusChanges(previous, current)).toEqual([]);
  });
});

describe("findDepartedJobs", () => {
  test.each([ExtractionStatus.enum.pending, ExtractionStatus.enum.running])(
    "returns a %s job that left the page, as it was last seen (AC22)",
    (status) => {
      const gone = jobWith("gone", status);
      const stays = jobWith("stays", ExtractionStatus.enum.pending);

      expect(findDepartedJobs([gone, stays], [stays])).toEqual([gone]);
    }
  );

  test.each([ExtractionStatus.enum.completed, ExtractionStatus.enum.failed, ExtractionStatus.enum.cancelled])(
    "leaves out a %s job that left the page",
    (status) => {
      expect(findDepartedJobs([jobWith("gone", status)], [])).toEqual([]);
    }
  );

  test("returns nothing when no job left the page", () => {
    const previous = [jobWith("a", ExtractionStatus.enum.pending)];
    const current = [jobWith("a", ExtractionStatus.enum.completed), jobWith("new", ExtractionStatus.enum.pending)];

    expect(findDepartedJobs(previous, current)).toEqual([]);
  });
});
