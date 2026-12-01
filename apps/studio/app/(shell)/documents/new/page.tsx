import type { Metadata } from "next";

import { maxUploadMb } from "~/data/env/server";
import { ChooseFormList } from "~/features/extractions/components/choose-form-list";
import { NewDocumentStep, NewDocumentStepper } from "~/features/extractions/components/new-document-stepper";
import { UploadStepLayout } from "~/features/extractions/components/upload-step-layout";
import { submitExtraction } from "~/features/extractions/server/actions/submit-extraction.action";
import { TemplateNotFound } from "~/features/templates/components/template-not-found";
import { getTemplate, listTemplates, TEMPLATE_PAGE_SIZE } from "~/features/templates/server/services/template.service";
import { type TemplatesResult, TemplatesStatus } from "~/features/templates/types/templates-result";
import { firstValue, parseTemplateListParams } from "~/features/templates/utils/template-list-params";
import { createLogger } from "~/lib/logger";

const log = createLogger({ module: "documents-new-page" });

export const metadata: Metadata = {
  title: "New document"
};

/** The forms come from the API at request time; the build must not need the API. */
export const dynamic = "force-dynamic";

/** A down or failing API is a state of the Choose form list, not an error page: the step still renders. */
async function loadFormList(page: number, search: string): Promise<TemplatesResult> {
  const [error, templatePage] = await listTemplates({ page, search });
  if (error) {
    log
      .withError(error)
      .withMetadata({ ...error.logContext, page })
      .warn("Failed to load the forms to choose from");
    return { status: TemplatesStatus.unavailable };
  }
  return {
    pageSize: TEMPLATE_PAGE_SIZE,
    status: TemplatesStatus.ok,
    templates: templatePage.items,
    total: templatePage.total
  };
}

/**
 * The step lives in the URL: no `?template` is Choose form, a `?template=<id>` is Upload. A missing form (an unknown id,
 * or one that is not a UUID and so is never sent) is an empty state of the Upload step, not a 404 of the whole page.
 */
async function loadData(searchParams: PageProps<"/documents/new">["searchParams"]) {
  const params = await searchParams;
  const { page, search } = parseTemplateListParams(params);
  const templateId = firstValue(params.template).trim();

  if (templateId === "") {
    return { page, result: await loadFormList(page, search), search, step: NewDocumentStep.chooseForm } as const;
  }

  const [error, template] = await getTemplate(templateId);
  if (error?.isNotFound || error?.isValidation) {
    return { step: NewDocumentStep.upload, template: null } as const;
  }
  if (error) {
    log
      .withError(error)
      .withMetadata({ ...error.logContext, templateId })
      .error("Failed to load the form");
    throw new Error("Failed to load the form", { cause: error });
  }
  return { step: NewDocumentStep.upload, template } as const;
}

export default async function NewDocumentPage({ searchParams }: PageProps<"/documents/new">) {
  const data = await loadData(searchParams);

  return (
    <>
      <header className="flex flex-col gap-2">
        <h1 className="text-heading-h1">New document</h1>
        <p className="text-mute">Upload a document and the API will find the fields defined in the selected form.</p>
      </header>
      <NewDocumentStepper current={data.step} />
      {data.step === NewDocumentStep.chooseForm ? (
        <ChooseFormList page={data.page} result={data.result} search={data.search} />
      ) : data.template === null ? (
        <TemplateNotFound
          description="This form does not exist. It may have been deleted. Choose another form to continue."
          linkHref="/documents/new"
          linkLabel="Choose form"
        />
      ) : (
        <UploadStepLayout
          maxMb={maxUploadMb}
          onSubmitAction={submitExtraction.bind(null, data.template.id)}
          template={data.template}
        />
      )}
    </>
  );
}
