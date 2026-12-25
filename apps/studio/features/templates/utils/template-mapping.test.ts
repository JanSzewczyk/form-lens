import type { TemplateResponse } from "@form-lens/api-client/schemas/template-response";
import { describe, expect, test } from "vitest";

import {
  fieldValuesBuilder,
  templateFormValuesBuilder
} from "~/features/templates/test/builders/template-form-values.builder";
import { buildResponsePreview, emptyTemplateFormValues, toFormValues, toTemplateBody } from "./template-mapping";

const stored: Pick<TemplateResponse, "description" | "fields" | "name"> = {
  description: "Supplier invoices",
  fields: [
    {
      allowed_values: null,
      description: "Number",
      maximum: null,
      minimum: null,
      name: "invoice_number",
      pattern: "^INV-",
      required: true,
      type: "text"
    },
    {
      allowed_values: null,
      description: "",
      maximum: 100,
      minimum: 0.5,
      name: "total",
      pattern: null,
      required: false,
      type: "number"
    },
    { allowed_values: ["paid", "open"], description: "", name: "status", type: "choice" }
  ],
  name: "Invoice"
};

describe("toTemplateBody", () => {
  test("maps the Invoice form with one text field to the API body (AC12)", () => {
    expect(toTemplateBody(templateFormValuesBuilder.one())).toEqual({
      description: "",
      fields: [
        {
          allowed_values: null,
          description: "",
          maximum: null,
          minimum: null,
          name: "invoice_number",
          pattern: null,
          required: false,
          type: "text"
        }
      ],
      name: "Invoice"
    });
  });

  test("keeps the range of a number, the pattern of a text and the values of a choice", () => {
    const body = toTemplateBody(toFormValues(stored));

    expect(body.fields[0]).toMatchObject({ pattern: "^INV-", required: true });
    expect(body.fields[1]).toMatchObject({ maximum: 100, minimum: 0.5 });
    expect(body.fields[2]).toMatchObject({ allowed_values: ["paid", "open"] });
  });

  test("drops what the type does not take", () => {
    const body = toTemplateBody(
      templateFormValuesBuilder.one({
        overrides: {
          fields: [
            fieldValuesBuilder.one({
              overrides: { allowedValues: "a", key: "flag", maximum: "3", minimum: "1", pattern: "x", type: "boolean" }
            })
          ]
        }
      })
    );

    expect(body.fields[0]).toMatchObject({ allowed_values: null, maximum: null, minimum: null, pattern: null });
  });
});

describe("toFormValues", () => {
  test("fills every property of an edited template (AC17)", () => {
    const values = toFormValues(stored);

    expect(values.name).toBe("Invoice");
    expect(values.description).toBe("Supplier invoices");
    expect(values.fields[0]).toMatchObject({ key: "invoice_number", pattern: "^INV-", required: true, type: "text" });
    expect(values.fields[1]).toMatchObject({ maximum: "100", minimum: "0.5", type: "number" });
    expect(values.fields[2]).toMatchObject({ allowedValues: "paid\nopen", description: "", required: false });
  });
});

describe("buildResponsePreview", () => {
  test("is an empty object while there are no fields", () => {
    expect(buildResponsePreview(emptyTemplateFormValues().fields)).toBe("{ }");
  });

  test("lists the keys in the order of the fields with their types (AC16)", () => {
    const fields = [
      fieldValuesBuilder.one({ overrides: { key: "total", type: "number" } }),
      fieldValuesBuilder.one({ overrides: { key: "issued_on", type: "date" } })
    ];

    expect(buildResponsePreview(fields)).toBe('{\n  "total": "number",\n  "issued_on": "date"\n}');
    expect(buildResponsePreview([...fields].reverse())).toBe('{\n  "issued_on": "date",\n  "total": "number"\n}');
  });

  test("skips a field whose key is not typed yet", () => {
    expect(
      buildResponsePreview([
        fieldValuesBuilder.one({ overrides: { key: "" } }),
        fieldValuesBuilder.one({ overrides: { key: "a", type: "boolean" } })
      ])
    ).toBe('{\n  "a": "boolean"\n}');
  });
});

describe("toTemplateBody and toFormValues, the edges", () => {
  test("keeps a bound of zero and a negative bound, which are not 'no bound'", () => {
    const body = toTemplateBody(
      templateFormValuesBuilder.one({
        overrides: {
          fields: [
            fieldValuesBuilder.one({ overrides: { key: "balance", maximum: "0", minimum: "-5", type: "integer" } })
          ]
        }
      })
    );

    expect(body.fields[0]).toMatchObject({ maximum: 0, minimum: -5 });
  });

  test("shows a stored bound of zero as 0, not as an empty box (AC17)", () => {
    const values = toFormValues({
      description: "",
      fields: [{ maximum: 0, minimum: 0, name: "balance", type: "number" }],
      name: "Ledger"
    });

    expect(values.fields[0]).toMatchObject({ maximum: "0", minimum: "0" });
  });

  test("gives a field the API sent without optional properties an empty, usable row", () => {
    const values = toFormValues({ description: "", fields: [{ name: "flag", type: "boolean" }], name: "Flags" });

    expect(values.fields[0]).toEqual(fieldValuesBuilder.one({ overrides: { key: "flag", type: "boolean" } }));
  });

  test("loses nothing on the way out and back in for every type (AC17, AC18)", () => {
    const values = templateFormValuesBuilder.one({
      overrides: {
        description: "All six types",
        fields: [
          fieldValuesBuilder.one({
            overrides: { description: "Top right", key: "invoice_number", pattern: "^INV-[0-9]+$", required: true }
          }),
          fieldValuesBuilder.one({ overrides: { key: "total", maximum: "10000", minimum: "0.5", type: "number" } }),
          fieldValuesBuilder.one({ overrides: { key: "units", maximum: "9", minimum: "1", type: "integer" } }),
          fieldValuesBuilder.one({ overrides: { key: "paid", type: "boolean" } }),
          fieldValuesBuilder.one({ overrides: { key: "issued_on", type: "date" } }),
          fieldValuesBuilder.one({ overrides: { allowedValues: "paid\nopen\nvoid", key: "status", type: "choice" } })
        ]
      }
    });

    expect(toFormValues({ description: "", ...toTemplateBody(values) })).toEqual(values);
  });

  test("sends a pattern with no spaces cut off the ends of it as typed by the user", () => {
    const body = toTemplateBody(
      templateFormValuesBuilder.one({
        overrides: { fields: [fieldValuesBuilder.one({ overrides: { key: "code", pattern: " ^A B$ " } })] }
      })
    );

    // A space is a character of a regular expression; the stricter reading keeps it.
    expect(body.fields[0]?.pattern).toBe(" ^A B$ ");
  });
});

describe("buildResponsePreview, after the rows were changed (AC16)", () => {
  test("follows the order of the rows for every type", () => {
    const fields = [
      fieldValuesBuilder.one({ overrides: { key: "a", type: "boolean" } }),
      fieldValuesBuilder.one({ overrides: { key: "b", type: "choice" } }),
      fieldValuesBuilder.one({ overrides: { key: "c", type: "integer" } }),
      fieldValuesBuilder.one({ overrides: { key: "d", type: "text" } })
    ];

    expect(buildResponsePreview([fields[3], fields[0], fields[2], fields[1]] as typeof fields)).toBe(
      '{\n  "d": "text",\n  "a": "boolean",\n  "c": "integer",\n  "b": "choice"\n}'
    );
  });

  test("is valid JSON whose key order is the order of the rows", () => {
    const preview = buildResponsePreview([
      fieldValuesBuilder.one({ overrides: { key: "z" } }),
      fieldValuesBuilder.one({ overrides: { key: "a", type: "date" } })
    ]);

    expect(Object.entries(JSON.parse(preview) as Record<string, string>)).toEqual([
      ["z", "text"],
      ["a", "date"]
    ]);
  });
});
