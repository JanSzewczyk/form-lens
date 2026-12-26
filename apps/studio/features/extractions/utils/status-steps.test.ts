import { ExtractionStatus } from "@form-lens/api-client/schemas/extraction-status";
import { describe, expect, test } from "vitest";

import { BADGE, getStatusSummary, StatusStepState } from "./status-steps";

function statesOf(status: ExtractionStatus) {
  return getStatusSummary(status).steps.map((step) => [step.title, step.state]);
}

describe("BADGE", () => {
  test.each(ExtractionStatus.options)("gives the %s status the badge of its summary", (status) => {
    expect(BADGE[status]).toEqual(getStatusSummary(status).badge);
  });
});

describe("getStatusSummary", () => {
  test("shows Uploaded done and Waiting in queue current for a pending extraction, badge Waiting (AC19)", () => {
    expect(statesOf(ExtractionStatus.enum.pending)).toEqual([
      ["Uploaded", StatusStepState.completed],
      ["Waiting in queue", StatusStepState.current],
      ["Reading document", StatusStepState.upcoming],
      ["Done", StatusStepState.upcoming]
    ]);
    expect(getStatusSummary(ExtractionStatus.enum.pending).badge.label).toBe("Waiting");
  });

  test("shows Reading document current for a running extraction (AC20)", () => {
    expect(statesOf(ExtractionStatus.enum.running)).toEqual([
      ["Uploaded", StatusStepState.completed],
      ["Waiting in queue", StatusStepState.completed],
      ["Reading document", StatusStepState.current],
      ["Done", StatusStepState.upcoming]
    ]);
    expect(getStatusSummary(ExtractionStatus.enum.running).badge.label).toBe("In progress");
  });

  test.each([
    [ExtractionStatus.enum.completed, "Done", "Completed"],
    [ExtractionStatus.enum.failed, "Failed", "Failed"],
    [ExtractionStatus.enum.cancelled, "Cancelled", "Cancelled"]
  ])("ends a %s extraction with every step done, the last one named %s", (status, lastTitle, badge) => {
    const { steps, badge: summaryBadge } = getStatusSummary(status);

    expect(steps.map((step) => step.state)).toEqual([
      StatusStepState.completed,
      StatusStepState.completed,
      StatusStepState.completed,
      StatusStepState.completed
    ]);
    expect(steps.at(-1)?.title).toBe(lastTitle);
    expect(summaryBadge.label).toBe(badge);
  });
});
