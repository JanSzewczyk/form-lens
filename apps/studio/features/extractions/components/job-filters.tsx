"use client";

import { ExtractionStatus } from "@form-lens/api-client/schemas/extraction-status";
import { Button } from "@szum-tech/design-system";
import Link from "next/link";
import * as React from "react";

import { type JobListParams, jobListHref } from "~/features/extractions/utils/job-list-params";
import { BADGE } from "~/features/extractions/utils/status-steps";

type JobFiltersProps = {
  params: JobListParams;
  forms: Array<{ id: string; name: string }>;
};

/**
 * A plain GET form, so it works before hydration: applying it loads `/jobs?status=...&form=...`. It carries the sort
 * and never the page, so a changed filter starts from page 1.
 */
export function JobFilters({ params, forms }: JobFiltersProps) {
  const { status, templateId, sort, order } = params;
  const hasFilters = status.length > 0 || templateId !== null;
  /**
   * A failed load of the forms brings none. The last ones stay offered, because a removed selected `<option>`, applied
   * or not yet, makes the browser fall back to "All forms". State above the `<form>`, so it outlives the form's key.
   */
  const [lastForms, setLastForms] = React.useState(forms);
  if (forms.length > 0 && forms !== lastForms) {
    setLastForms(forms);
  }
  const offeredForms = forms.length > 0 ? forms : lastForms;
  /**
   * The page adds a form it looked up to `forms`. One it could not check (the forms or the lookup failed) still filters
   * the list, so the select must show it.
   */
  const isUnlistedForm = templateId !== null && !offeredForms.some((form) => form.id === templateId);
  /** One keyed list, so the selected `<option>` stays in the DOM when its name comes and goes. */
  const formOptions = isUnlistedForm ? [{ id: templateId, name: "Selected form" }, ...offeredForms] : offeredForms;

  return (
    <form
      action="/jobs"
      aria-label="Filter jobs"
      className="flex flex-wrap items-end gap-4"
      /* The controls are uncontrolled: a new key resets them after "Clear filters" or Back. */
      key={`${status.join(",")}|${templateId ?? ""}`}
      method="get"
    >
      <input name="sort" type="hidden" value={sort} />
      <input name="order" type="hidden" value={order} />
      <fieldset className="flex flex-col gap-2">
        <legend className="text-body-sm mb-2">Status</legend>
        <div className="flex min-h-9 flex-wrap items-center gap-4">
          {ExtractionStatus.options.map((value) => (
            <label className="text-body-sm flex items-center gap-2" key={value}>
              {/* szum-ds-ignore no-native-element: the GET form must work before hydration; Checkbox needs JavaScript */}
              <input
                className="accent-primary size-4"
                defaultChecked={status.includes(value)}
                name="status"
                type="checkbox"
                value={value}
              />
              {BADGE[value].label}
            </label>
          ))}
        </div>
      </fieldset>
      <label className="text-body-sm flex flex-col gap-2">
        Form
        {/* szum-ds-ignore no-native-element: the GET form must work before hydration; Select needs JavaScript */}
        <select
          className="border-border bg-background text-foreground focus-visible:ring-ring h-9 max-w-64 rounded border px-3 focus-visible:ring-2 focus-visible:outline-none"
          defaultValue={templateId ?? ""}
          name="form"
        >
          <option value="">All forms</option>
          {formOptions.map((form) => (
            <option key={form.id} value={form.id}>
              {form.name}
            </option>
          ))}
        </select>
      </label>
      <Button type="submit" variant="outline">
        Apply filters
      </Button>
      {hasFilters ? (
        <Button asChild variant="ghost">
          <Link href={jobListHref(params, { status: [], templateId: null })}>Clear filters</Link>
        </Button>
      ) : null}
    </form>
  );
}
