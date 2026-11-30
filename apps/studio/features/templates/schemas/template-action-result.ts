export const TemplateActionFailureKind = {
  notFound: "not-found",
  unavailable: "unavailable",
  validation: "validation"
} as const;

export type TemplateActionFailureKind = (typeof TemplateActionFailureKind)[keyof typeof TemplateActionFailureKind];

/**
 * What a template action returns. Success never comes back as a value: the action redirects, so the only answer
 * the form receives is a failure, with the input kept in the browser.
 */
export type TemplateActionFailure = {
  error: string;
  /** Messages by form path, for example `name` or `fields.0.key`; a path of `fields` is the list as a whole. */
  fieldErrors: Record<string, string>;
  kind: TemplateActionFailureKind;
  success: false;
};
