import { build, type Overrides } from "mimicry-js";

import {
  TemplateFieldType,
  type TemplateFieldValues,
  type TemplateFormValues
} from "~/features/templates/schemas/template-form-schema";

type BuildConfig<T> = { overrides?: Overrides<T> };

/**
 * The part of a mimicry-js builder these tests use. Typing the builders with it fixes the result type: the library's
 * own `one<Result>` takes its `Result` from where the call sits, so in a story's `args` it came out as `T | undefined`.
 *
 * These builders make the editor's form values, which the API does not know; API shapes come from the factories in
 * `@form-lens/api-client/mocks/model`.
 */
type Builder<T> = {
  many(count: number, config?: BuildConfig<T>): Array<T>;
  one(config?: BuildConfig<T>): T;
};

/** A new, untouched field row of the editor: what the Add field button appends. Tests name what they assert on. */
export const fieldValuesBuilder: Builder<TemplateFieldValues> = build<TemplateFieldValues>({
  fields: {
    allowedValues: "",
    description: "",
    key: "",
    maximum: "",
    minimum: "",
    pattern: "",
    required: false,
    type: TemplateFieldType.text
  }
});

/** A valid form: the "Invoice" template with one text field `invoice_number`. */
export const templateFormValuesBuilder: Builder<TemplateFormValues> = build<TemplateFormValues>({
  fields: {
    description: "",
    fields: () => [fieldValuesBuilder.one({ overrides: { key: "invoice_number" } })],
    name: "Invoice"
  }
});
