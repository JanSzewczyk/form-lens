import { faker } from "@faker-js/faker";
import addonA11y from "@storybook/addon-a11y";
import addonDocs from "@storybook/addon-docs";
import { DocsContainer, type DocsContainerProps } from "@storybook/addon-docs/blocks";
import { definePreview } from "@storybook/nextjs-vite";
import { DARK_MODE_EVENT_NAME } from "@storybook-community/storybook-dark-mode";
import { setupWorker } from "msw/browser";
import addonMsw from "msw-storybook-addon";
import * as React from "react";
import { ThemeProvider } from "~/components/providers/theme-provider";

import dark from "./theme/dark";
import light from "./theme/light";

import "../app/globals.css";

// Stories build their API data with the Faker factories of `@form-lens/api-client/mocks` when their module loads. Each
// Storybook load takes a new seed; STORYBOOK_FAKER_SEED repeats one. Vitest reseeds with its run's seed.
const pinnedSeed = Number.parseInt(import.meta.env.STORYBOOK_FAKER_SEED ?? "", 10);
const fakerSeed = faker.seed(Number.isSafeInteger(pinnedSeed) ? pinnedSeed : undefined);
if (import.meta.env.MODE !== "test") {
  // biome-ignore lint/suspicious/noConsole: the seed is what repeats a story's data
  console.info(`Faker seed ${fakerSeed} (repeat with STORYBOOK_FAKER_SEED=${fakerSeed})`);
}

export function DarkModeDocsContainer(props: DocsContainerProps) {
  const [isDark, setDark] = React.useState(true);

  React.useEffect(() => {
    props.context.channel.on(DARK_MODE_EVENT_NAME, setDark);

    return () => props.context.channel.removeListener(DARK_MODE_EVENT_NAME, setDark);
  }, [props.context.channel]);
  return <DocsContainer {...props} theme={isDark ? dark : light} />;
}

/**
 * Storybook decorator that provides theme context for components.
 * Syncs with Storybook's dark mode addon.
 */
function ThemeDecorator({ children }: { children: React.ReactNode }) {
  const [isDark, setDark] = React.useState(true);

  React.useEffect(() => {
    // Listen for Storybook dark mode changes
    const channel = (
      window as unknown as {
        __STORYBOOK_ADDONS_CHANNEL__?: {
          on: (event: string, callback: (isDark: boolean) => void) => void;
          removeListener: (event: string, callback: (isDark: boolean) => void) => void;
        };
      }
    ).__STORYBOOK_ADDONS_CHANNEL__;
    if (channel) {
      channel.on(DARK_MODE_EVENT_NAME, setDark);
      return () => channel.removeListener(DARK_MODE_EVENT_NAME, setDark);
    }
  }, []);

  return (
    <ThemeProvider
      attribute="class"
      defaultTheme={isDark ? "dark" : "light"}
      disableTransitionOnChange
      enableSystem={false}
      forcedTheme={isDark ? "dark" : "light"}
    >
      {children}
    </ThemeProvider>
  );
}

/**
 * Starts the MSW service worker once for all stories. A request no handler matches goes to the network as it is, since
 * the same worker sees Storybook's and Vite's own module requests.
 */
async function startMockServiceWorker() {
  const worker = setupWorker();
  await worker.start({ onUnhandledFrame: "bypass", quiet: true });
  return worker;
}

export default definePreview({
  addons: [addonA11y(), addonDocs(), addonMsw(startMockServiceWorker)],
  decorators: [
    (Story) => (
      <ThemeDecorator>
        <Story />
      </ThemeDecorator>
    )
  ],
  parameters: {
    a11y: {
      options: {
        xpath: true
      },
      // 'todo' - show a11y violations in the test UI only
      // 'error' - fail CI on a11y violations
      // 'off' - skip a11y checks entirely
      test: "todo"
    },
    controls: {
      matchers: {
        color: /(background|color)$/i,
        date: /Date$/
      }
    },
    darkMode: {
      classTarget: "html",
      current: "dark",
      dark,
      light,
      stylePreview: true
    },
    docs: {
      container: DarkModeDocsContainer,
      controls: {
        sort: "requiredFirst"
      }
    },
    nextjs: {
      appDirectory: true
    }
  }
});
