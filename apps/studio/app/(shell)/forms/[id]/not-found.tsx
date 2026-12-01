import { TemplateNotFound } from "~/features/templates/components/template-not-found";

export default function FormNotFound() {
  return (
    <TemplateNotFound
      description="This form does not exist. It may have been deleted."
      linkHref="/forms"
      linkLabel="Back to Forms"
    />
  );
}
