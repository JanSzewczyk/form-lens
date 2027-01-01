import { Button, Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from "@szum-tech/design-system";
import Link from "next/link";

type TemplateNotFoundProps = {
  description: string;
  linkHref: string;
  linkLabel: string;
};

/** The empty state for a form that does not exist, with one way on. */
export function TemplateNotFound({ description, linkHref, linkLabel }: TemplateNotFoundProps) {
  return (
    <Empty className="border">
      <EmptyHeader>
        <EmptyTitle className="text-heading-h3!">Form not found</EmptyTitle>
        <EmptyDescription className="text-mute">{description}</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button asChild>
          <Link href={linkHref}>{linkLabel}</Link>
        </Button>
      </EmptyContent>
    </Empty>
  );
}
