import { ExtractionStatus } from "@form-lens/api-client/schemas/extraction-status";

export const StatusStepState = {
  completed: "completed",
  current: "current",
  upcoming: "upcoming"
} as const;

export type StatusStepState = (typeof StatusStepState)[keyof typeof StatusStepState];

type StatusStep = { key: string; state: StatusStepState; title: string };

type StatusBadgeVariant = "primary" | "secondary" | "success" | "error";

type StatusSummary = {
  badge: { label: string; variant: StatusBadgeVariant };
  /** The h4 line of the status card. */
  headline: string;
  steps: Array<StatusStep>;
};

const FINAL_STEP_TITLE: Record<ExtractionStatus, string> = {
  [ExtractionStatus.enum.cancelled]: "Cancelled",
  [ExtractionStatus.enum.completed]: "Done",
  [ExtractionStatus.enum.failed]: "Failed",
  [ExtractionStatus.enum.pending]: "Done",
  [ExtractionStatus.enum.running]: "Done"
};

/** How many of the four steps are behind the extraction; the step at that index is the current one. */
const STEPS_BEHIND: Record<ExtractionStatus, number> = {
  [ExtractionStatus.enum.cancelled]: 4,
  [ExtractionStatus.enum.completed]: 4,
  [ExtractionStatus.enum.failed]: 4,
  [ExtractionStatus.enum.pending]: 1,
  [ExtractionStatus.enum.running]: 2
};

/** The label and variant of a status badge. */
export const BADGE: Record<ExtractionStatus, StatusSummary["badge"]> = {
  [ExtractionStatus.enum.cancelled]: { label: "Cancelled", variant: "secondary" },
  [ExtractionStatus.enum.completed]: { label: "Completed", variant: "success" },
  [ExtractionStatus.enum.failed]: { label: "Failed", variant: "error" },
  [ExtractionStatus.enum.pending]: { label: "Waiting", variant: "secondary" },
  [ExtractionStatus.enum.running]: { label: "In progress", variant: "primary" }
};

const HEADLINE: Record<ExtractionStatus, string> = {
  [ExtractionStatus.enum.cancelled]: "The extraction was cancelled",
  [ExtractionStatus.enum.completed]: "The document has been read",
  [ExtractionStatus.enum.failed]: "The extraction failed",
  [ExtractionStatus.enum.pending]: "Waiting in queue",
  [ExtractionStatus.enum.running]: "Reading document"
};

/** The status stepper (Uploaded → Waiting in queue → Reading document → Done, Failed or Cancelled) and the badge. */
export function getStatusSummary(status: ExtractionStatus): StatusSummary {
  const titles = ["Uploaded", "Waiting in queue", "Reading document", FINAL_STEP_TITLE[status]];
  const behind = STEPS_BEHIND[status];

  return {
    badge: BADGE[status],
    headline: HEADLINE[status],
    steps: titles.map((title, index) => ({
      key: `step-${index}`,
      state:
        index < behind
          ? StatusStepState.completed
          : index === behind
            ? StatusStepState.current
            : StatusStepState.upcoming,
      title
    }))
  };
}
