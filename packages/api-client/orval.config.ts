import { faker } from "@faker-js/faker";
import { defineConfig, type InputTransformerFn } from "orval";

// ORVAL_OUT lets `generate:check` write to a temporary folder and compare it with the committed one.
const out = process.env.ORVAL_OUT ?? "src/generated";

// Orval writes `minLength` of a binary upload as `zod.instanceof(Blob).min(1)`, which does not exist; the API refuses
// an empty file with 400 itself, so the length is dropped from binary properties before generation.
const dropBinaryMinLength: InputTransformerFn = (spec) => {
  for (const schema of Object.values(spec.components?.schemas ?? {})) {
    if (typeof schema !== "object") {
      continue;
    }
    for (const property of Object.values(schema.properties ?? {})) {
      if (typeof property === "object" && property.contentMediaType === "application/octet-stream") {
        delete property.minLength;
      }
    }
  }
  return spec;
};

export default defineConfig({
  formlens: {
    input: { override: { transformer: dropBinaryMinLength }, target: "../../apps/api/openapi.json" },
    output: {
      client: "fetch",
      clean: true,
      indexFiles: false,
      mock: {
        generators: [
          { delay: false, type: "msw" },
          { schemas: true, type: "faker" }
        ]
      },
      mode: "tags-split",
      namingConvention: "kebab-case",
      override: {
        // `shared` with an `inferred` mutator: each operation returns what `customFetch` returns, the
        // `[ApiError, null] | [null, data]` tuple. Without the response envelope Orval hands `customFetch` only the type
        // of the success body (`customFetchFetcher<TemplateResponse>`).
        fetch: { includeHttpResponseReturnType: false, runtimeImplementationStyle: "shared", runtimeValidation: true },
        includeZodSchemaInArguments: true,
        mock: {
          // Orval passes the anchored `pattern` of a field name to `faker.helpers.fromRegExp`, which writes the
          // anchors into the value; the generated schema then rejects the mock.
          schemas: {
            FieldSpec: { properties: { name: () => faker.helpers.fromRegExp(/[a-z][a-z0-9_]{2,20}/) } }
          }
        },
        mutator: { inferred: true, name: "customFetch", path: "./src/fetcher.ts" }
      },
      schemas: { path: `${out}/model`, type: "zod" },
      target: out,
      // A path parameter such as `a?x=1` or `%2e%2e` is sent as one segment instead of reshaping the URL.
      urlEncodeParameters: true
    }
  }
});
