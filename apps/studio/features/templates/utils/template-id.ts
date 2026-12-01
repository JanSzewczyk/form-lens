import { z } from "zod";

const templateIdSchema = z.uuid();

/** Whether a route or form value can name a template: the API ids are UUIDs. */
export function isTemplateId(id: string): boolean {
  return templateIdSchema.safeParse(id).success;
}
