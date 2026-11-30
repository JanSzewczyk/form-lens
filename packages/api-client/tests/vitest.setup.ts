import { faker } from "@faker-js/faker";
import { beforeEach, inject, vi } from "vitest";

declare module "vitest" {
  export interface ProvidedContext {
    /** The Faker seed of this run, chosen in `vitest.config.ts`. */
    fakerSeed: number;
  }
}

// `server-only` throws outside a React Server environment; the tests run in plain Node.
vi.mock("server-only", () => ({}));

// Every test starts from the run's seed, so it gets the same data on its own or after others.
beforeEach(({ onTestFailed }) => {
  const seed = inject("fakerSeed");
  faker.seed(seed);
  onTestFailed(() => {
    console.info(`Faker seed ${seed}: repeat with FAKER_SEED=${seed}`);
  });
});
