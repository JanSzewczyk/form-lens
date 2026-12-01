"use server";

import { deleteTemplate as deleteTemplateRequest } from "@form-lens/api-client/client/templates";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { mapTemplateNotFound } from "~/features/templates/server/actions/map-template-failure";
import { FORMS_PATH, runTemplateRequest } from "~/features/templates/server/actions/run-template-request";
import type { TemplateActionFailure } from "~/features/templates/types/template-action-result";
import { isTemplateId } from "~/features/templates/utils/template-id";
import { setToastCookie } from "~/lib/toast/server/toast.cookie";

export async function deleteTemplate(templateId: string): Promise<TemplateActionFailure> {
  if (!isTemplateId(templateId)) {
    return mapTemplateNotFound();
  }

  const failure = await runTemplateRequest("deleteTemplate", deleteTemplateRequest(templateId));
  if (failure) {
    return failure;
  }

  revalidatePath(FORMS_PATH);
  await setToastCookie("Form deleted");
  redirect(FORMS_PATH);
}
