import { randomInt } from "node:crypto";
import { defineConfig } from "vitest/config";

// The generated mocks draw from Faker. Each run takes a new seed, so the tests meet varied data; FAKER_SEED repeats a run.
// The seed goes into the environment, since Vitest reads this file more than once per run.
if (!Number.isSafeInteger(Number.parseInt(process.env.FAKER_SEED ?? "", 10))) {
  process.env.FAKER_SEED = String(randomInt(2 ** 31));
  console.info(`Faker seed ${process.env.FAKER_SEED} (repeat with FAKER_SEED=${process.env.FAKER_SEED})`);
}
const fakerSeed = Number.parseInt(process.env.FAKER_SEED ?? "", 10);

export default defineConfig({
  test: {
    environment: "node",
    provide: { fakerSeed },
    setupFiles: ["./tests/vitest.setup.ts"],
    include: ["src/**/*.test.ts"],
    coverage: {
      // src/generated is made by Orval and checked by generate:check; only the hand-written code is measured.
      include: ["src/**/*.ts"],
      exclude: ["src/generated/**", "src/**/*.test.ts"],
      provider: "v8",
      reporter: ["text", "json-summary"],
      thresholds: { branches: 100, functions: 100, lines: 100, statements: 100 },
    },
  },
});
