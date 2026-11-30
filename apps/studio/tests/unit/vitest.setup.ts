import "@testing-library/jest-dom/vitest";
import { afterAll, afterEach, beforeAll, beforeEach, vi } from "vitest";

import { reportFakerSeedOnFailure, seedFaker } from "../faker-seed";
import { API_URL, server } from "./msw/server";

// `server-only` throws when it is imported outside a Server Component build; here it is a no-op.
vi.mock("server-only", () => ({}));
// Environment validation is skipped in tests, so the API address has no default: the client would get none.
vi.stubEnv("FORMLENS_API_URL", API_URL);

// The API mocks from `@form-lens/api-client/mocks` draw from Faker, seeded per run (`vitest.config.ts`). The seed here
// covers data built when a test file loads; the seed per test keeps a test the same, on its own or after others.
seedFaker();
reportFakerSeedOnFailure();

beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
beforeEach(() => {
  seedFaker();
});
afterEach(() => {
  server.resetHandlers();
  vi.restoreAllMocks();
});
afterAll(() => server.close());
