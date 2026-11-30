declare global {
  interface ImportMetaEnv {
    /** Repeats the Faker data of a Storybook load (`.storybook/preview.tsx`). */
    readonly STORYBOOK_FAKER_SEED?: string;
  }
}

export {};
