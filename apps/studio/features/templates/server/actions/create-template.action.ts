"use server";

import { createTemplate as createTemplateRequest } from "@form-lens/api-client/client/templates";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { type TemplateFormValues, templateFormSchema } from "~/features/templates/schemas/template-form-schema";
import { mapInvalidInput } from "~/features/templates/server/actions/map-template-failure";
import { FORMS_PATH, runTemplateRequest } from "~/features/templates/server/actions/run-template-request";
import type { TemplateActionFailure } from "~/features/templates/types/template-action-result";
import { toTemplateBody } from "~/features/templates/utils/template-mapping";
import { setToastCookie } from "~/lib/toast/server/toast.cookie";

export async function createTemplate(input: TemplateFormValues): Promise<TemplateActionFailure> {
  const parsed = templateFormSchema.safeParse(input);
  if (!parsed.success) {
    return mapInvalidInput(parsed.error);
  }

  const failure = await runTemplateRequest("createTemplate", createTemplateRequest(toTemplateBody(parsed.data)));
  if (failure) {
    return failure;
  }

  revalidatePath(FORMS_PATH);
  await setToastCookie("Form created");
  redirect(FORMS_PATH);
}
