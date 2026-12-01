import { expect, fn } from "storybook/test";
import preview from "~/.storybook/preview";

import { ErrorFallback } from "./error-fallback";

const meta = preview.meta({
  args: {
    description: "This page could not be loaded. The FormLens API may be unavailable.",
    error: Object.assign(new Error("API down"), { digest: "1234567890" }),
    onRetry: fn()
  },
  component: ErrorFallback,
  parameters: { layout: "padded" },
  title: "Layout/Error fallback"
});

export const WithDigest = meta.story({});

WithDigest.test("Shows the error reference and retries on Try again", async ({ args, canvas, userEvent }) => {
  await expect(canvas.getByRole("alert")).toBeVisible();
  await expect(canvas.getByText("Something went wrong")).toBeVisible();
  await expect(canvas.getByText("Error reference: 1234567890")).toBeVisible();

  await userEvent.click(canvas.getByRole("button", { name: "Try again" }));

  await expect(args.onRetry).toHaveBeenCalledOnce();
});

WithDigest.test("Never shows the error message, which may hold server details", async ({ canvas }) => {
  await expect(canvas.queryByText("API down")).toBeNull();
});

export const WithoutDigest = meta.story({ args: { error: new Error("client failure") } });

WithoutDigest.test("Leaves out the reference line when the error has no digest", async ({ canvas }) => {
  await expect(canvas.queryByText(/Error reference/)).toBeNull();
});
