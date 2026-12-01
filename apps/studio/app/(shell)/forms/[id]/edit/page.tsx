import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { TemplateEditor } from "~/features/templates/components/template-editor";
import { deleteTemplate } from "~/features/templates/server/actions/delete-template.action";
import { updateTemplate } from "~/features/templates/server/actions/update-template.action";
import { getTemplate } from "~/features/templates/server/services/template.service";
import { toFormValues } from "~/features/templates/utils/template-mapping";
import { createLogger } from "~/lib/logger";

const log = createLogger({ module: "forms-edit-page" });

/** The template comes from the API at request time; the build must not need the API. */
export const dynamic = "force-dynamic";

/** The API answers 422 for an id it cannot read: for the user that is no such form either. */
async function loadData(id: string) {
  const [error, template] = await getTemplate(id);

  if (error?.isNotFound || error?.isValidation) {
    notFound();
  }
  if (error) {
    log
      .withError(error)
      .withMetadata({ ...error.logContext, templateId: id })
      .error("Failed to load the form");
    throw new Error("Failed to load the form", { cause: error });
  }
  return { template };
}

export async function generateMetadata({ params }: PageProps<"/forms/[id]/edit">): Promise<Metadata> {
  const { id } = await params;
  const [, template] = await getTemplate(id);

  return { title: template ? `Edit ${template.name}` : "Edit form" };
}

export default async function EditFormPage({ params }: PageProps<"/forms/[id]/edit">) {
  const { id } = await params;
  const { template } = await loadData(id);

  return (
    <>
      <header className="flex flex-col gap-1">
        <h1 className="text-heading-h1">Edit form</h1>
        <p className="text-mute">Version {template.version}. Saving replaces the fields and raises the version.</p>
      </header>
      <TemplateEditor
        initialValues={toFormValues(template)}
        mode="edit"
        onDeleteAction={deleteTemplate.bind(null, id)}
        onSubmitAction={updateTemplate.bind(null, id)}
      />
    </>
  );
}
