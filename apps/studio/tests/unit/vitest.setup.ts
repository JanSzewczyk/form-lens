import "@testing-library/jest-dom/vitest";
import { faker } from "@faker-js/faker";
import { afterAll, afterEach, beforeAll, beforeEach, vi } from "vitest";

import { API_URL, server } from "./msw/server";

// `server-only` throws when it is imported outside a Server Component build; here it is a no-op.
vi.mock("server-only", () => ({}));
// Environment validation is skipped in tests, so the API address has no default: the client would get none.
vi.stubEnv("FORMLENS_API_URL", API_URL);

beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
// The API mocks from `@form-lens/api-client/mocks` draw from Faker: a seed per test keeps every run, and every test on
// its own, the same.
beforeEach(() => {
  faker.seed(20_261_130);
});
afterEach(() => {
  server.resetHandlers();
  vi.restoreAllMocks();
});
afterAll(() => server.close());
