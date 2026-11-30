import { faker } from "@faker-js/faker";
import { beforeEach, inject } from "vitest";

declare module "vitest" {
  export interface ProvidedContext {
    /** The Faker seed of this run, chosen in `vitest.config.ts`. */
    fakerSeed: number;
  }
}

/** Seeds Faker with this run's seed. */
export function seedFaker(): void {
  faker.seed(inject("fakerSeed"));
}

/** Names the seed under every failed test, so the failure can be repeated with the same data. */
export function reportFakerSeedOnFailure(): void {
  beforeEach(({ onTestFailed }) => {
    onTestFailed(() => {
      const seed = inject("fakerSeed");
      // biome-ignore lint/suspicious/noConsole: the seed is what repeats a failed test
      console.info(`Faker seed ${seed}: repeat with FAKER_SEED=${seed}`);
    });
  });
}
