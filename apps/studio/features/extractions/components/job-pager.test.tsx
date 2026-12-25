import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test } from "vitest";

import { type JobListParams, parseJobListParams } from "~/features/extractions/utils/job-list-params";

import { JobPager } from "./job-pager";

function render(total: number, params: Partial<JobListParams> = {}) {
  return renderToStaticMarkup(<JobPager params={{ ...parseJobListParams({}), ...params }} total={total} />);
}

function hrefOf(html: string, rel: "prev" | "next"): string | undefined {
  const link = new RegExp(`<a[^>]*rel="${rel}"[^>]*>`).exec(html)?.[0];
  return link ? /href="([^"]*)"/.exec(link)?.[1]?.replaceAll("&amp;", "&") : undefined;
}

function isDisabled(html: string, label: "Previous" | "Next"): boolean {
  return new RegExp(`<button[^>]*disabled=""[^>]*>${label}</button>`).test(html);
}

describe("JobPager", () => {
  test("disables previous on the first page and links next to page 2 (AC3, AC4)", () => {
    const html = render(45);

    expect(isDisabled(html, "Previous")).toBe(true);
    expect(isDisabled(html, "Next")).toBe(false);
    expect(hrefOf(html, "next")).toBe("/jobs?page=2");
    expect(html).toContain("Page 1 of 3 · 45 jobs");
  });

  test("disables next on the last page and keeps filters and sort in the previous link (AC3, AC4)", () => {
    const html = render(45, { order: "asc", page: 3, sort: "filename", status: ["failed"] });

    expect(isDisabled(html, "Next")).toBe(true);
    expect(hrefOf(html, "prev")).toBe("/jobs?status=failed&sort=filename&order=asc&page=2");
  });

  test("links both neighbours of a middle page with the filters and the sort (AC3, AC4)", () => {
    const html = render(60, {
      order: "asc",
      page: 2,
      sort: "filename",
      status: ["failed"],
      templateId: "3f0a6a52-6c1e-4a4b-9c55-0d4f4a3b2c11"
    });
    const list = "/jobs?status=failed&form=3f0a6a52-6c1e-4a4b-9c55-0d4f4a3b2c11&sort=filename&order=asc";

    expect(hrefOf(html, "prev")).toBe(list);
    expect(hrefOf(html, "next")).toBe(`${list}&page=3`);
    expect(html).toContain("Page 2 of 3 · 60 jobs");
  });

  test.each([
    [20, 1],
    [21, 2],
    [40, 2]
  ])("counts %i jobs as %i pages", (total, pages) => {
    expect(render(total)).toContain(`of ${pages} ·`);
  });

  test("ends at page 2 for exactly 40 jobs (AC4)", () => {
    expect(isDisabled(render(40, { page: 2 }), "Next")).toBe(true);
  });

  test("disables both on a single page and counts one job in the singular (AC4)", () => {
    const html = render(1);

    expect(isDisabled(html, "Previous")).toBe(true);
    expect(isDisabled(html, "Next")).toBe(true);
    expect(html).toContain("1 job<");
  });
});
