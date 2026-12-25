import { ExtractionStatus } from "@form-lens/api-client/schemas/extraction-status";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import type { ExtractionView } from "~/features/extractions/schemas/extraction";

import { type ExtractionPollUpdate, ExtractionPollUpdateKind, startExtractionPoller } from "./extraction-poller";

/**
 * The fetch of the Studio route is injected rather than served by MSW: the tests count requests exactly under fake
 * timers, and MSW's interceptor does not settle deterministically when `setTimeout` is faked.
 */
const URL = "/api/extractions/10000000-0000-4000-8000-000000000001";
const INTERVAL_MS = 3000;

function viewWith(status: ExtractionStatus): ExtractionView {
  return {
    created_at: "2026-11-26T08:00:00Z",
    fields: [{ name: "invoice_number", required: true, type: "text" }],
    filename: "invoice_118_2026.pdf",
    id: "10000000-0000-4000-8000-000000000001",
    missing_required: [],
    status,
    template_id: "00000000-0000-4000-8000-000000000001",
    template_name: "VAT invoice"
  };
}

class FakeDocument extends EventTarget {
  hidden = false;

  setHidden(isHidden: boolean) {
    this.hidden = isHidden;
    this.dispatchEvent(new Event("visibilitychange"));
  }
}

type Answer = () => Promise<Response>;

/** Starts a poller whose route answers in turn with `answers` (the last one repeats). */
function setup({
  initialStatus = ExtractionStatus.enum.pending,
  answers = [() => Promise.resolve(Response.json(viewWith(ExtractionStatus.enum.pending)))]
}: {
  initialStatus?: ExtractionStatus;
  answers?: Array<Answer>;
} = {}) {
  const visibility = new FakeDocument();
  const updates: Array<ExtractionPollUpdate> = [];
  let call = 0;
  const fetchImpl = vi.fn<typeof fetch>(() => {
    const answer = answers[Math.min(call, answers.length - 1)] as Answer;
    call += 1;
    return answer();
  });
  const stop = startExtractionPoller({
    fetchImpl,
    initialStatus,
    intervalMs: INTERVAL_MS,
    onUpdate: (update) => updates.push(update),
    url: URL,
    visibility: visibility as unknown as Document
  });
  return { fetchImpl, stop, updates, visibility };
}

function json(status: ExtractionStatus): Answer {
  return () => Promise.resolve(Response.json(viewWith(status)));
}

function statusCode(code: number): Answer {
  return () => Promise.resolve(Response.json({}, { status: code }));
}

describe("startExtractionPoller", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  test("checks the Studio route every 3 s with no-store, not on start", async () => {
    const { fetchImpl, stop } = setup();

    await vi.advanceTimersByTimeAsync(INTERVAL_MS - 1);
    expect(fetchImpl).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1);
    expect(fetchImpl).toHaveBeenCalledOnce();
    expect(fetchImpl).toHaveBeenCalledWith(URL, expect.objectContaining({ cache: "no-store" }));

    await vi.advanceTimersByTimeAsync(INTERVAL_MS * 2);
    expect(fetchImpl).toHaveBeenCalledTimes(3);
    stop();
  });

  test("checks every 3000 ms when no interval is given", async () => {
    const fetchImpl = vi.fn<typeof fetch>(() =>
      Promise.resolve(Response.json(viewWith(ExtractionStatus.enum.pending)))
    );
    const stop = startExtractionPoller({
      fetchImpl,
      initialStatus: ExtractionStatus.enum.pending,
      onUpdate: () => undefined,
      url: URL,
      visibility: new FakeDocument() as unknown as Document
    });

    await vi.advanceTimersByTimeAsync(2999);
    expect(fetchImpl).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(fetchImpl).toHaveBeenCalledOnce();

    await vi.advanceTimersByTimeAsync(2999);
    expect(fetchImpl).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(1);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    stop();
  });

  test("reports pending, running and completed in turn within 3 s each, then stops (AC21, AC22)", async () => {
    const { fetchImpl, updates } = setup({
      answers: [json(ExtractionStatus.enum.running), json(ExtractionStatus.enum.completed)]
    });

    await vi.advanceTimersByTimeAsync(INTERVAL_MS);
    expect(updates.at(-1)).toEqual({
      extraction: viewWith(ExtractionStatus.enum.running),
      kind: ExtractionPollUpdateKind.found
    });

    await vi.advanceTimersByTimeAsync(INTERVAL_MS);
    expect(updates.at(-1)).toEqual({
      extraction: viewWith(ExtractionStatus.enum.completed),
      kind: ExtractionPollUpdateKind.found
    });

    await vi.advanceTimersByTimeAsync(INTERVAL_MS * 10);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  test.each([ExtractionStatus.enum.completed, ExtractionStatus.enum.failed, ExtractionStatus.enum.cancelled])(
    "never checks an extraction that is already %s, not even when the tab comes back (AC22)",
    async (status) => {
      const { fetchImpl, visibility } = setup({ initialStatus: status });

      await vi.advanceTimersByTimeAsync(INTERVAL_MS * 10);
      visibility.setHidden(true);
      visibility.setHidden(false);
      await vi.advanceTimersByTimeAsync(INTERVAL_MS * 10);

      expect(fetchImpl).not.toHaveBeenCalled();
    }
  );

  test("stops at failed and cancelled answers too (AC22)", async () => {
    const { fetchImpl, visibility } = setup({ answers: [json(ExtractionStatus.enum.failed)] });

    await vi.advanceTimersByTimeAsync(INTERVAL_MS);
    visibility.setHidden(true);
    visibility.setHidden(false);
    await vi.advanceTimersByTimeAsync(INTERVAL_MS * 10);

    expect(fetchImpl).toHaveBeenCalledOnce();
  });

  test.each([ExtractionStatus.enum.completed, ExtractionStatus.enum.failed, ExtractionStatus.enum.cancelled])(
    "stops after an answer of %s, even when the tab comes back (AC22)",
    async (status) => {
      const { fetchImpl, updates, visibility } = setup({ answers: [json(status)] });

      await vi.advanceTimersByTimeAsync(INTERVAL_MS);
      visibility.setHidden(true);
      visibility.setHidden(false);
      await vi.advanceTimersByTimeAsync(INTERVAL_MS * 10);

      expect(updates).toEqual([{ extraction: viewWith(status), kind: ExtractionPollUpdateKind.found }]);
      expect(fetchImpl).toHaveBeenCalledOnce();
    }
  );

  test("started in a hidden tab, sends nothing until the tab is visible, then checks at once (AC23)", async () => {
    const visibility = new FakeDocument();
    visibility.hidden = true;
    const fetchImpl = vi.fn<typeof fetch>(() =>
      Promise.resolve(Response.json(viewWith(ExtractionStatus.enum.pending)))
    );
    const stop = startExtractionPoller({
      fetchImpl,
      initialStatus: ExtractionStatus.enum.pending,
      intervalMs: INTERVAL_MS,
      onUpdate: () => undefined,
      url: URL,
      visibility: visibility as unknown as Document
    });

    await vi.advanceTimersByTimeAsync(INTERVAL_MS * 10);
    expect(fetchImpl).not.toHaveBeenCalled();

    visibility.setHidden(false);
    expect(fetchImpl).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(INTERVAL_MS);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    stop();
  });

  test("sends nothing while the tab is hidden, however long (AC23)", async () => {
    const { fetchImpl, visibility, stop } = setup();

    visibility.setHidden(true);
    await vi.advanceTimersByTimeAsync(60 * 60 * 1000);

    expect(fetchImpl).not.toHaveBeenCalled();
    stop();
  });

  test("checks once at once when the tab is visible again, then every 3 s (AC23)", async () => {
    const { fetchImpl, visibility, stop } = setup();
    visibility.setHidden(true);
    await vi.advanceTimersByTimeAsync(INTERVAL_MS * 5);

    visibility.setHidden(false);
    await vi.advanceTimersByTimeAsync(0);
    expect(fetchImpl).toHaveBeenCalledOnce();

    await vi.advanceTimersByTimeAsync(INTERVAL_MS - 1);
    expect(fetchImpl).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(1);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    stop();
  });

  test("schedules nothing when a check answers after the tab was hidden", async () => {
    let answer: (response: Response) => void = () => undefined;
    const { fetchImpl, visibility, stop } = setup({
      answers: [() => new Promise<Response>((resolve) => (answer = resolve))]
    });
    await vi.advanceTimersByTimeAsync(INTERVAL_MS);
    expect(fetchImpl).toHaveBeenCalledOnce();

    visibility.setHidden(true);
    answer(Response.json(viewWith(ExtractionStatus.enum.running)));
    await vi.advanceTimersByTimeAsync(INTERVAL_MS * 10);

    expect(fetchImpl).toHaveBeenCalledOnce();
    stop();
  });

  test("aborts a check in flight when the tab comes back, so only one chain runs", async () => {
    const { fetchImpl, visibility, updates, stop } = setup({
      answers: [() => new Promise<Response>(() => undefined), json(ExtractionStatus.enum.running)]
    });
    await vi.advanceTimersByTimeAsync(INTERVAL_MS);
    const firstSignal = fetchImpl.mock.calls[0]?.[1]?.signal;

    visibility.setHidden(true);
    visibility.setHidden(false);
    await vi.advanceTimersByTimeAsync(0);

    expect(firstSignal?.aborted).toBe(true);
    expect(updates).toEqual([
      { extraction: viewWith(ExtractionStatus.enum.running), kind: ExtractionPollUpdateKind.found }
    ]);
    await vi.advanceTimersByTimeAsync(INTERVAL_MS);
    expect(fetchImpl).toHaveBeenCalledTimes(3);
    stop();
  });

  test("reports unreachable on a 502 and on a failed request, keeps checking, and clears it on the next answer (AC29)", async () => {
    const { fetchImpl, updates, stop } = setup({
      answers: [
        statusCode(502),
        () => Promise.reject(new TypeError("Failed to fetch")),
        json(ExtractionStatus.enum.running)
      ]
    });

    await vi.advanceTimersByTimeAsync(INTERVAL_MS);
    expect(updates.at(-1)).toEqual({ kind: ExtractionPollUpdateKind.unreachable });
    await vi.advanceTimersByTimeAsync(INTERVAL_MS);
    expect(updates.at(-1)).toEqual({ kind: ExtractionPollUpdateKind.unreachable });
    await vi.advanceTimersByTimeAsync(INTERVAL_MS);
    expect(updates.at(-1)).toEqual({
      extraction: viewWith(ExtractionStatus.enum.running),
      kind: ExtractionPollUpdateKind.found
    });
    expect(fetchImpl).toHaveBeenCalledTimes(3);
    stop();
  });

  test("treats an answer that is not an extraction as unreachable", async () => {
    const { updates, stop } = setup({ answers: [() => Promise.resolve(Response.json({ status: "weird" }))] });

    await vi.advanceTimersByTimeAsync(INTERVAL_MS);

    expect(updates).toEqual([{ kind: ExtractionPollUpdateKind.unreachable }]);
    stop();
  });

  test("stops and reports not found when the extraction disappears, e.g. its result expired (AC28)", async () => {
    const { fetchImpl, updates } = setup({ answers: [statusCode(404)] });

    await vi.advanceTimersByTimeAsync(INTERVAL_MS * 5);

    expect(updates).toEqual([{ kind: ExtractionPollUpdateKind.notFound }]);
    expect(fetchImpl).toHaveBeenCalledOnce();
  });

  test("stop() aborts the request in flight, drops its answer and ignores later tab changes", async () => {
    let answer: (response: Response) => void = () => undefined;
    const { fetchImpl, visibility, updates, stop } = setup({
      answers: [() => new Promise<Response>((resolve) => (answer = resolve))]
    });
    await vi.advanceTimersByTimeAsync(INTERVAL_MS);
    const signal = fetchImpl.mock.calls[0]?.[1]?.signal;

    stop();
    answer(Response.json(viewWith(ExtractionStatus.enum.running)));
    visibility.setHidden(true);
    visibility.setHidden(false);
    await vi.advanceTimersByTimeAsync(INTERVAL_MS * 5);

    expect(signal?.aborted).toBe(true);
    expect(updates).toEqual([]);
    expect(fetchImpl).toHaveBeenCalledOnce();
  });
});
