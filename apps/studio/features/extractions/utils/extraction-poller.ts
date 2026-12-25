import type { ExtractionStatus } from "@form-lens/api-client/schemas/extraction-status";
import { type ExtractionView, extractionViewSchema, FINAL_STATUSES } from "~/features/extractions/schemas/extraction";

export const ExtractionPollUpdateKind = {
  found: "found",
  notFound: "not-found",
  unreachable: "unreachable"
} as const;

/** What a check found out; `unreachable` stays until the next check that reaches the API. */
export type ExtractionPollUpdate =
  | { kind: typeof ExtractionPollUpdateKind.found; extraction: ExtractionView }
  | { kind: typeof ExtractionPollUpdateKind.notFound }
  | { kind: typeof ExtractionPollUpdateKind.unreachable };

/** The part of `document` the poller needs, so a test can hand it a plain `EventTarget`. */
type VisibilitySource = Pick<Document, "hidden" | "addEventListener" | "removeEventListener">;

type ExtractionPollerOptions = {
  url: string;
  initialStatus: ExtractionStatus;
  /** Time between checks; 3 s unless a story or test needs another. */
  intervalMs?: number;
  /** Only tests pass one; the browser's `fetch` otherwise. */
  fetchImpl?: typeof fetch;
  visibility: VisibilitySource;
  onUpdate(update: ExtractionPollUpdate): void;
};

const POLL_INTERVAL_MS = 3000;
const REQUEST_TIMEOUT_MS = 10_000;

/**
 * Asks the Studio route for the extraction once, with a 10 s deadline that `signal` adds to. It never throws: a failed,
 * aborted or unreadable answer is "unreachable".
 */
export async function checkExtraction(
  url: string,
  { fetchImpl = fetch, signal }: { fetchImpl?: typeof fetch; signal?: AbortSignal } = {}
): Promise<ExtractionPollUpdate> {
  const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  try {
    const response = await fetchImpl(url, {
      cache: "no-store",
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout
    });
    if (response.status === 404) {
      return { kind: ExtractionPollUpdateKind.notFound };
    }
    if (!response.ok) {
      return { kind: ExtractionPollUpdateKind.unreachable };
    }
    const parsed = extractionViewSchema.safeParse(await response.json());
    return parsed.success
      ? { extraction: parsed.data, kind: ExtractionPollUpdateKind.found }
      : { kind: ExtractionPollUpdateKind.unreachable };
  } catch {
    return { kind: ExtractionPollUpdateKind.unreachable };
  }
}

/**
 * Asks the Studio route for the extraction every `intervalMs` (3 s by default), one request at a time: the next check
 * is scheduled only after the previous one answered. It never starts for a final status, stops at the first final
 * status or 404, sends nothing while the tab is hidden and checks once at once when the tab is visible again. A failed
 * request counts as "unreachable" and the checks go on. Returns `stop`, which also aborts the request in flight.
 */
export function startExtractionPoller({
  url,
  initialStatus,
  intervalMs = POLL_INTERVAL_MS,
  fetchImpl = fetch,
  visibility,
  onUpdate
}: ExtractionPollerOptions): () => void {
  if (FINAL_STATUSES.includes(initialStatus)) {
    return () => undefined;
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  let inFlight: AbortController | undefined;
  let isStopped = false;

  function clearTimer() {
    clearTimeout(timer);
    timer = undefined;
  }

  function schedule() {
    clearTimer();
    if (!isStopped && !visibility.hidden) {
      timer = setTimeout(() => void run(), intervalMs);
    }
  }

  async function run() {
    clearTimer();
    inFlight?.abort();
    const controller = new AbortController();
    inFlight = controller;
    const update = await checkExtraction(url, { fetchImpl, signal: controller.signal });
    /** A check that was aborted (the tab came back, or the page left) is not the newest; its answer is dropped. */
    if (inFlight !== controller || isStopped) {
      return;
    }
    inFlight = undefined;
    onUpdate(update);
    const isFinal =
      update.kind === ExtractionPollUpdateKind.notFound ||
      (update.kind === ExtractionPollUpdateKind.found && FINAL_STATUSES.includes(update.extraction.status));
    if (isFinal) {
      stop();
      return;
    }
    schedule();
  }

  function handleVisibilityChange() {
    if (visibility.hidden) {
      clearTimer();
      return;
    }
    void run();
  }

  function stop() {
    isStopped = true;
    clearTimer();
    inFlight?.abort();
    inFlight = undefined;
    visibility.removeEventListener("visibilitychange", handleVisibilityChange);
  }

  visibility.addEventListener("visibilitychange", handleVisibilityChange);
  schedule();
  return stop;
}
