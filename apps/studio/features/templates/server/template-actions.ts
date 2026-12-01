"use server";

import { type ApiError, ApiFailure, type ApiResult } from "@form-lens/api-client";
import {
  createTemplate as createTemplateRequest,
  deleteTemplate as deleteTemplateRequest,
  replaceTemplate
} from "@form-lens/api-client/client/templates";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import type { TemplateActionFailure } from "~/features/templates/schemas/template-action-result";
import { type TemplateFormValues, templateFormSchema } from "~/features/templates/schemas/template-form-schema";
import { mapInvalidInput, mapProblem, mapUnreachable } from "~/features/templates/server/map-service-error";
import { toTemplateBody } from "~/features/templates/utils/template-mapping";
import { createLogger } from "~/lib/logger";
import { setToastCookie } from "~/lib/toast/server/toast.cookie";

const log = createLogger({ module: "templates-actions" });

const FORMS_PATH = "/forms";

/**
 * Runs one API call. `undefined` is success; a failure is already mapped for the user and logged. It never throws,
 * so the `redirect` that follows can stay outside any `try`.
 */
async function callApi(
  operation: string,
  request: Promise<ApiResult<unknown>>
): Promise<TemplateActionFailure | undefined> {
  const [error] = await request;
  if (!error) {
    return undefined;
  }
  return error.failure === ApiFailure.HTTP ? refused(operation, error) : unreachable(operation, error);
}

function refused(operation: string, error: ApiError): TemplateActionFailure {
  log.withMetadata({ ...error.logContext, operation }).warn("Template request refused");
  return mapProblem(error.status ?? 0, error.problem);
}

function unreachable(operation: string, error: ApiError): TemplateActionFailure {
  log
    .withError(error)
    .withMetadata({ ...error.logContext, operation })
    .error("Template request failed");
  return mapUnreachable();
}

const templateIdSchema = z.uuid();

/** An id that is not a UUID cannot name a template; it never reaches the API. */
function isTemplateId(templateId: string): boolean {
  return templateIdSchema.safeParse(templateId).success;
}

export async function createTemplate(input: TemplateFormValues): Promise<TemplateActionFailure> {
  const parsed = templateFormSchema.safeParse(input);
  if (!parsed.success) {
    return mapInvalidInput(parsed.error);
  }

  const failure = await callApi("createTemplate", createTemplateRequest(toTemplateBody(parsed.data)));
  if (failure) {
    return failure;
  }

  revalidatePath(FORMS_PATH);
  await setToastCookie("Form created");
  redirect(FORMS_PATH);
}

export async function updateTemplate(templateId: string, input: TemplateFormValues): Promise<TemplateActionFailure> {
  const parsed = templateFormSchema.safeParse(input);
  if (!parsed.success) {
    return mapInvalidInput(parsed.error);
  }

  if (!isTemplateId(templateId)) {
    return mapProblem(404, undefined);
  }

  const failure = await callApi("updateTemplate", replaceTemplate(templateId, toTemplateBody(parsed.data)));
  if (failure) {
    return failure;
  }

  revalidatePath(FORMS_PATH);
  await setToastCookie("Form saved");
  redirect(FORMS_PATH);
}

export async function deleteTemplate(templateId: string): Promise<TemplateActionFailure> {
  if (!isTemplateId(templateId)) {
    return mapProblem(404, undefined);
  }

  const failure = await callApi("deleteTemplate", deleteTemplateRequest(templateId));
  if (failure) {
    return failure;
  }

  revalidatePath(FORMS_PATH);
  await setToastCookie("Form deleted");
  redirect(FORMS_PATH);
}
