import { Button } from "@szum-tech/design-system";
import { PlusIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { TemplateList } from "~/features/templates/components/template-list";
import { listTemplates, TEMPLATE_PAGE_SIZE } from "~/features/templates/server/services/template.service";
import { type TemplatesResult, TemplatesStatus } from "~/features/templates/types/templates-result";
import { parseTemplateListParams } from "~/features/templates/utils/template-list-params";
import { createLogger } from "~/lib/logger";

const log = createLogger({ module: "forms-list-page" });

export const metadata: Metadata = {
  title: "Forms"
};

/** The list comes from the API at request time; the build must not need the API. */
export const dynamic = "force-dynamic";

/** A down or failing API is a state of the list, not an error page: the page still renders. */
async function loadData(searchParams: PageProps<"/forms">["searchParams"]) {
  const { page, search } = parseTemplateListParams(await searchParams);
  const [error, templatePage] = await listTemplates({ page, search });

  let result: TemplatesResult;
  if (error) {
    log
      .withError(error)
      .withMetadata({ ...error.logContext, page })
      .warn("Failed to load the forms");
    result = { status: TemplatesStatus.unavailable };
  } else {
    result = {
      pageSize: TEMPLATE_PAGE_SIZE,
      status: TemplatesStatus.ok,
      templates: templatePage.items,
      total: templatePage.total
    };
  }
  return { now: new Date(), page, result, search };
}

export default async function FormsPage({ searchParams }: PageProps<"/forms">) {
  const { now, page, result, search } = await loadData(searchParams);

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex flex-col gap-2">
          <h1 className="text-heading-h1">Forms</h1>
          <p className="text-mute">Templates that tell FormLens which fields to find in a document.</p>
        </div>
        <Button asChild startIcon={<PlusIcon aria-hidden />}>
          <Link href="/forms/new">New form</Link>
        </Button>
      </div>
      <TemplateList now={now} page={page} result={result} search={search} />
    </>
  );
}
