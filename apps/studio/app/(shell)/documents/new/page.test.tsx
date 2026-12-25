import { getFieldSpecMock, getTemplateResponseMock } from "@form-lens/api-client/mocks/model";
import {
  getGetTemplateMockHandler,
  getListTemplatesMockHandler,
  getListTemplatesResponseMock
} from "@form-lens/api-client/mocks/templates";
import type { TemplateResponse } from "@form-lens/api-client/schemas/template-response";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, test, vi } from "vitest";

import { resetLog } from "~/tests/unit/mock-logger";
import { apiUrl, HttpResponse, http, onlyFor, problem, server } from "~/tests/unit/msw/server";

vi.mock("~/features/extractions/server/actions/submit-extraction.action", () => ({ submitExtraction: vi.fn() }));
/** Primed here: importing the env logs that the runtime limit was capped, before any `beforeEach` runs. */
vi.mock("~/lib/logger", async () => {
  const mockLogger = await import("~/tests/unit/mock-logger");
  mockLogger.resetLog();
  return mockLogger.loggerModule;
});
/** The real client call behind a spy, so a test can see that an id was never sent to the API. */
vi.mock("@form-lens/api-client/client/templates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@form-lens/api-client/client/templates")>();
  return { ...actual, getTemplate: vi.fn(actual.getTemplate) };
});
/** The runtime value asks for 50 MB, but the build allowed 25 MB: the page offers 25 MB (AC12). */
vi.hoisted(() => {
  vi.stubEnv("FORMLENS_MAX_UPLOAD_MB", "50");
  vi.stubEnv("FORMLENS_BUILD_MAX_UPLOAD_MB", "25");
});

import { getTemplate as getTemplateRequest } from "@form-lens/api-client/client/templates";

import NewDocumentPage, { metadata } from "./page";

const TEMPLATE_ID = "6f1c1b5e-0f0e-4b1e-9d36-3f0d8f9c2a10";
/** The API creates its ids with `uuid.uuid7()`. */
const UUID_V7 = "019a6f3e-8c2b-7d41-9a3e-5b2c1d0e4f6a";

async function renderPage(query: Record<string, string | Array<string>>) {
  const element = await NewDocumentPage({ params: Promise.resolve({}), searchParams: Promise.resolve(query) } as never);
  return renderToStaticMarkup(element);
}

beforeEach(() => {
  resetLog();
  vi.mocked(getTemplateRequest).mockClear();
});

describe("New document page", () => {
  test("shows Choose form with a card per form when no template is chosen (AC1)", async () => {
    const forms = Array.from({ length: 2 }, () => getTemplateResponseMock());
    server.use(
      getListTemplatesMockHandler(
        getListTemplatesResponseMock({ items: forms, limit: 12, offset: 0, total: forms.length })
      )
    );

    const html = await renderPage({});

    expect(metadata.title).toBe("New document");
    expect(html.match(/<h1[^>]*>([^<]*)<\/h1>/)?.[1]).toBe("New document");
    for (const form of forms) {
      expect(html).toContain(`href="/documents/new?template=${form.id}"`);
    }
    expect(html).toContain('aria-current="step"');
  });

  test("sends the search to the API and keeps it in the box (AC2)", async () => {
    const searched: Array<string | null> = [];
    server.use(
      getListTemplatesMockHandler(({ request }) => {
        searched.push(new URL(request.url).searchParams.get("search"));
        return getListTemplatesResponseMock({
          items: [getTemplateResponseMock({ name: "VAT invoice" })],
          limit: 12,
          offset: 0,
          total: 1
        });
      })
    );

    const html = await renderPage({ q: "invoice" });

    expect(searched).toEqual(["invoice"]);
    expect(html).toContain("VAT invoice");
    expect(html).toContain('value="invoice"');
  });

  test("shows the Upload step with the chosen form, its fields and the build-time size limit (AC5, AC6, AC12)", async () => {
    const template = getTemplateResponseMock({
      fields: Array.from({ length: 8 }, () => getFieldSpecMock()),
      id: TEMPLATE_ID,
      name: "VAT invoice"
    });
    server.use(getGetTemplateMockHandler(onlyFor(TEMPLATE_ID, template)));

    const html = await renderPage({ template: TEMPLATE_ID });

    expect(html).toContain("VAT invoice");
    expect(html).toContain("8 fields to find");
    expect(html).toContain("Start analysis");
    expect(html.replaceAll("<!-- -->", "")).toContain("max 25 MB");
    for (const field of template.fields) {
      expect(html).toContain(field.name);
    }
  });

  test("says the form was not found and links back to Choose form (AC8)", async () => {
    server.use(http.get(apiUrl(`/v1/templates/${TEMPLATE_ID}`), () => problem(404)));

    const html = await renderPage({ template: TEMPLATE_ID });

    expect(html).toContain("Form not found");
    expect(html).toMatch(/<a[^>]*href="\/documents\/new"[^>]*>Choose form<\/a>/);
    expect(html).not.toContain("Start analysis");
    expect(getTemplateRequest).toHaveBeenCalledWith(TEMPLATE_ID);
  });

  test("throws to the error page when the API is down on the Upload step", async () => {
    server.use(http.get(apiUrl(`/v1/templates/${TEMPLATE_ID}`), () => HttpResponse.error()));

    await expect(renderPage({ template: TEMPLATE_ID })).rejects.toThrow("Failed to load the form");
  });
  test.each([
    ["a server error", () => problem(500)],
    ["a form of an unexpected shape", () => HttpResponse.json({ id: TEMPLATE_ID, name: "VAT invoice" })]
  ])(
    "throws to the error page, not to Form not found, when the API answers %s on the Upload step",
    async (_case, answer) => {
      server.use(http.get(apiUrl(`/v1/templates/${TEMPLATE_ID}`), answer));

      await expect(renderPage({ template: TEMPLATE_ID })).rejects.toThrow("Failed to load the form");
    }
  );

  test("lets the user page through every form, keeping the search (AC2, AC4)", async () => {
    const forms = Array.from({ length: 13 }, () => getTemplateResponseMock());
    const asked = servePagedForms(forms);

    const first = await renderPage({ q: "invoice" });
    const second = await renderPage({ page: "2", q: "invoice" });

    expect(asked).toEqual([
      { limit: "12", offset: "0", search: "invoice" },
      { limit: "12", offset: "12", search: "invoice" }
    ]);
    expect(first).toContain('href="/documents/new?q=invoice&amp;page=2"');
    expect(second).toContain('href="/documents/new?q=invoice"');
    const listed = [...templateLinks(first), ...templateLinks(second)];
    expect(listed).toEqual(forms.map((form) => form.id));
  });

  test.each([["abc"], ["0"], ["-3"]])("reads page %s as the first page", async (page) => {
    const asked = servePagedForms(Array.from({ length: 3 }, () => getTemplateResponseMock()));

    await renderPage({ page });

    expect(asked[0]?.offset).toBe("0");
  });

  test("does not show a page past the last one as an empty list (stricter reading of AC4)", async () => {
    servePagedForms(Array.from({ length: 13 }, () => getTemplateResponseMock()));

    const html = await renderPage({ page: "99" });

    expect(html).not.toContain("Page 99 of 2");
  });

  test.each([["not-a-uuid"], ["../extractions"], ["..%2Fextractions"], [`${TEMPLATE_ID}/../../extractions`]])(
    "says the form was not found for the id %s and never sends it to the API (AC8)",
    async (templateId) => {
      const html = await renderPage({ template: templateId });

      expect(html).toContain("Form not found");
      expect(html).toMatch(/<a[^>]*href="\/documents\/new"[^>]*>Choose form<\/a>/);
      expect(html).not.toContain("Start analysis");
      expect(getTemplateRequest).not.toHaveBeenCalled();
    }
  );

  test.each([
    ["a UUIDv7 as the API creates it", UUID_V7],
    ["an upper-case UUID", UUID_V7.toUpperCase()]
  ])("loads the form for %s (AC5, AC8)", async (_case, templateId) => {
    const template = getTemplateResponseMock({ id: templateId, name: "VAT invoice" });
    server.use(getGetTemplateMockHandler(onlyFor(templateId, template)));

    const html = await renderPage({ template: templateId });

    expect(getTemplateRequest).toHaveBeenCalledWith(templateId);
    expect(html).toContain("Start analysis");
    expect(html).not.toContain("Form not found");
  });

  test("trims the spaces around a UUID before loading the form (AC8)", async () => {
    const template = getTemplateResponseMock({ id: TEMPLATE_ID, name: "VAT invoice" });
    server.use(getGetTemplateMockHandler(onlyFor(TEMPLATE_ID, template)));

    const html = await renderPage({ template: `  ${TEMPLATE_ID}\n` });

    expect(getTemplateRequest).toHaveBeenCalledWith(TEMPLATE_ID);
    expect(html).toContain("Start analysis");
  });

  test.each([[""], ["   "]])(
    "shows Choose form for the empty template %j and loads no form (AC1, AC8)",
    async (templateId) => {
      const forms = Array.from({ length: 2 }, () => getTemplateResponseMock());
      server.use(
        getListTemplatesMockHandler(
          getListTemplatesResponseMock({ items: forms, limit: 12, offset: 0, total: forms.length })
        )
      );

      const html = await renderPage({ template: templateId });

      expect(getTemplateRequest).not.toHaveBeenCalled();
      expect(html).not.toContain("Form not found");
      for (const form of forms) {
        expect(html).toContain(`href="/documents/new?template=${form.id}"`);
      }
    }
  );

  test("reads only the first of repeated template values: a UUID first loads the form (AC8)", async () => {
    const template = getTemplateResponseMock({ id: TEMPLATE_ID, name: "VAT invoice" });
    server.use(getGetTemplateMockHandler(onlyFor(TEMPLATE_ID, template)));

    const html = await renderPage({ template: [TEMPLATE_ID, "../extractions"] });

    expect(getTemplateRequest).toHaveBeenCalledTimes(1);
    expect(getTemplateRequest).toHaveBeenCalledWith(TEMPLATE_ID);
    expect(html).toContain("Start analysis");
  });

  test("reads only the first of repeated template values: a path first is never sent (AC8)", async () => {
    const html = await renderPage({ template: ["../extractions", TEMPLATE_ID] });

    expect(html).toContain("Form not found");
    expect(getTemplateRequest).not.toHaveBeenCalled();
  });

  test.each([
    [`${TEMPLATE_ID}?limit=1`],
    [`${TEMPLATE_ID}#x`],
    [`${TEMPLATE_ID}\u0000`],
    [`${TEMPLATE_ID} ${TEMPLATE_ID}`],
    [`{${TEMPLATE_ID}}`],
    [TEMPLATE_ID.replaceAll("-", "")],
    ["6f1c1b5e-0f0e-4b1e-9d36-3f0d8f9c2a1z"],
    [".."],
    ["%2e%2e%2fextractions"],
    ["․․/extractions"]
  ])("says the form was not found for the id %j and never sends it to the API (AC8)", async (templateId) => {
    const html = await renderPage({ template: templateId });

    expect(html).toContain("Form not found");
    expect(getTemplateRequest).not.toHaveBeenCalled();
  });
});

/** The API's list endpoint over `forms`, sliced by `offset` and `limit`; returns what each request asked for. */
function servePagedForms(forms: Array<TemplateResponse>) {
  const asked: Array<{ limit: string | null; offset: string | null; search: string | null }> = [];
  server.use(
    getListTemplatesMockHandler(({ request }) => {
      const params = new URL(request.url).searchParams;
      asked.push({ limit: params.get("limit"), offset: params.get("offset"), search: params.get("search") });
      const offset = Number(params.get("offset") ?? 0);
      const limit = Number(params.get("limit") ?? 12);
      return getListTemplatesResponseMock({
        items: forms.slice(offset, offset + limit),
        limit,
        offset,
        total: forms.length
      });
    })
  );
  return asked;
}

function templateLinks(html: string): Array<string> {
  return [...html.matchAll(/href="\/documents\/new\?template=([^"]+)"/g)].map((match) => match[1] ?? "");
}
