import { vi } from "vitest";

// `server-only` throws outside a React Server environment; the tests run in plain Node.
vi.mock("server-only", () => ({}));
