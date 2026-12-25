import { getExtractionResponseMock } from "@form-lens/api-client/mocks/model";
import { ExtractionStatus } from "@form-lens/api-client/schemas/extraction-status";
import { afterEach, beforeEach, describe, expect, test as it, vi } from "vitest";

import { findStatusChanges, hasUnfinishedJob, type RefreshedJob, startJobListRefresh } from "./job-list-refresh";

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
  it.each([ExtractionStatus.enum.pending, ExtractionStatus.enum.running])(
    "is true when one job among finished ones is %s",
    (status) => {
      const jobs = [jobWith("a", ExtractionStatus.enum.completed), jobWith("b", status)];

      expect(hasUnfinishedJob(jobs)).toBe(true);
    }
  );

  it("is false when every job is completed, failed or cancelled", () => {
    const jobs = [
      jobWith("a", ExtractionStatus.enum.completed),
      jobWith("b", ExtractionStatus.enum.failed),
      jobWith("c", ExtractionStatus.enum.cancelled)
    ];

    expect(hasUnfinishedJob(jobs)).toBe(false);
  });

  it("is false for an empty page", () => {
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

  it("refreshes every 3 s, not on start, while a job is unfinished (AC18)", () => {
    const { onRefresh, stop } = setup();

    vi.advanceTimersByTime(INTERVAL_MS - 1);
    expect(onRefresh).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(onRefresh).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(INTERVAL_MS * 2);
    expect(onRefresh).toHaveBeenCalledTimes(3);
    stop();
  });

  it("never refreshes when every job is finished, not even when the tab comes back (AC18)", () => {
    const { onRefresh, visibility } = setup({
      statuses: [ExtractionStatus.enum.completed, ExtractionStatus.enum.failed]
    });

    vi.advanceTimersByTime(INTERVAL_MS * 10);
    visibility.setHidden(true);
    visibility.setHidden(false);
    vi.advanceTimersByTime(INTERVAL_MS * 10);

    expect(onRefresh).not.toHaveBeenCalled();
  });

  it("does not refresh while the tab is hidden, however long (AC18)", () => {
    const { onRefresh, visibility, stop } = setup();

    visibility.setHidden(true);
    vi.advanceTimersByTime(60 * 60 * 1000);

    expect(onRefresh).not.toHaveBeenCalled();
    stop();
  });

  it("refreshes once at once when the tab is visible again, then every 3 s (AC18)", () => {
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

  it("sends nothing in a tab that starts hidden until it is visible", () => {
    const { onRefresh, visibility, stop } = setup({ isHidden: true });

    vi.advanceTimersByTime(INTERVAL_MS * 10);
    expect(onRefresh).not.toHaveBeenCalled();
    visibility.setHidden(false);
    expect(onRefresh).toHaveBeenCalledTimes(1);
    stop();
  });

  it("keeps one timer when the tab reports visible twice", () => {
    const { onRefresh, visibility, stop } = setup();

    visibility.setHidden(false);
    visibility.setHidden(false);
    onRefresh.mockClear();
    vi.advanceTimersByTime(INTERVAL_MS);

    expect(onRefresh).toHaveBeenCalledTimes(1);
    stop();
  });

  it("sends no refresh on a tick while one is pending, and the next tick after it ends does (AC18)", () => {
    const { onRefresh, server, stop } = setup();
    server.isPending = true;

    vi.advanceTimersByTime(INTERVAL_MS * 3);
    expect(onRefresh).not.toHaveBeenCalled();

    server.isPending = false;
    vi.advanceTimersByTime(INTERVAL_MS);
    expect(onRefresh).toHaveBeenCalledTimes(1);
    stop();
  });

  it("sends no refresh on tab return while one is pending, and keeps the 3 s ticks (AC18)", () => {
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

  it("stop() ends the refreshes and ignores later tab changes", () => {
    const { onRefresh, visibility, stop } = setup();

    stop();
    visibility.setHidden(true);
    visibility.setHidden(false);
    vi.advanceTimersByTime(INTERVAL_MS * 10);

    expect(onRefresh).not.toHaveBeenCalled();
  });
});

describe("findStatusChanges", () => {
  it("returns every job whose status differs, with its new status (AC22)", () => {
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

  it("returns nothing for a refresh that changed no status (AC22)", () => {
    const previous = [jobWith("a", ExtractionStatus.enum.pending)];
    const current = [jobWith("a", ExtractionStatus.enum.pending)];

    expect(findStatusChanges(previous, current)).toEqual([]);
  });

  it("does not count a job that appeared on or left the page", () => {
    const previous = [jobWith("gone", ExtractionStatus.enum.running)];
    const current = [jobWith("new", ExtractionStatus.enum.completed)];

    expect(findStatusChanges(previous, current)).toEqual([]);
  });
});
