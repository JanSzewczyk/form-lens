import { ExtractionStatus } from "@form-lens/api-client/schemas/extraction-status";
import {
  Stepper,
  StepperIndicator,
  StepperItem,
  StepperNav,
  StepperSeparator,
  StepperTitle,
  StepperTrigger
} from "@szum-tech/design-system";
import { XIcon } from "lucide-react";
import { getStatusSummary, StatusStepState } from "~/features/extractions/utils/status-steps";

type StatusStepperProps = {
  status: ExtractionStatus;
};

/** Where the extraction is: Uploaded → Waiting in queue → Reading document → Done, Failed or Cancelled. */
export function StatusStepper({ status }: StatusStepperProps) {
  const { steps } = getStatusSummary(status);
  const current = steps.find((step) => step.state === StatusStepState.current);
  const isUnsuccessful = status === ExtractionStatus.enum.failed || status === ExtractionStatus.enum.cancelled;

  return (
    <Stepper aria-label="Extraction status" nonInteractive value={current?.key ?? ""}>
      {/* The design system lays a horizontal nav out as a row at every width; below `sm` it is stacked instead. */}
      <StepperNav className="items-start gap-3 data-[orientation=horizontal]:flex-col sm:items-center sm:gap-6 sm:data-[orientation=horizontal]:flex-row">
        {steps.map((step, index) => (
          <StepperItem completed={step.state === StatusStepState.completed} key={step.key} value={step.key}>
            <StepperTrigger>
              {/* The indicator of a completed step is a check, which would read as success on Failed and Cancelled. */}
              <StepperIndicator>
                {isUnsuccessful && index === steps.length - 1 ? <XIcon aria-hidden="true" className="size-4" /> : null}
              </StepperIndicator>
              <StepperTitle>{step.title}</StepperTitle>
            </StepperTrigger>
            {index < steps.length - 1 ? <StepperSeparator className="ml-3 hidden sm:block" /> : null}
          </StepperItem>
        ))}
      </StepperNav>
    </Stepper>
  );
}
