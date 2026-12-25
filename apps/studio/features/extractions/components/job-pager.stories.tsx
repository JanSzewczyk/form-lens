import * as React from "react";
import { expect } from "storybook/test";
import preview from "~/.storybook/preview";
import { type JobListParams, parseJobListParams } from "~/features/extractions/utils/job-list-params";

import { JobPager } from "./job-pager";

/**
 * Stands for the page: following a pager link hands the same pager the params of the link's URL, the way a client
 * navigation does. The button stands for a change that does not come from the pager; it leaves the focus where it is.
 */
function NavigatingPager({ params: initial, total }: React.ComponentProps<typeof JobPager>) {
  const [params, setParams] = React.useState<JobListParams>(initial);

  function followLink(event: React.MouseEvent) {
    const link = (event.target as Element).closest("a");
    if (!link) {
      return;
    }
    event.preventDefault();
    setParams(parseJobListParams(Object.fromEntries(new URL(link.href).searchParams)));
  }

  return (
    <div className="flex flex-col items-center gap-4" onClickCapture={followLink}>
      <JobPager params={params} total={total} />
      <button
        onClick={() => setParams({ ...params, page: 3 })}
        onMouseDown={(event) => event.preventDefault()}
        type="button"
      >
        Jump to the last page
      </button>
      <button type="button">Another control</button>
    </div>
  );
}

const meta = preview.meta({
  args: { params: parseJobListParams({}), total: 45 },
  component: JobPager,
  render: (args) => <NavigatingPager {...args} />,
  title: "Features/Extractions/Job Pager"
});

export const FirstPage = meta.story({});

FirstPage.test("Disables previous and links the next page", async ({ canvas }) => {
  await expect(canvas.getByRole("button", { name: "Previous" })).toBeDisabled();
  await expect(canvas.getByRole("link", { name: "Next" })).toHaveAttribute("href", "/jobs?page=2");
  await expect(canvas.getByText("Page 1 of 3 · 45 jobs")).toBeVisible();
});

FirstPage.test("Takes no focus on the first render", async ({ canvasElement }) => {
  await expect(canvasElement.ownerDocument.body).toHaveFocus();
});

export const MiddlePage = meta.story({ args: { params: parseJobListParams({ page: "2" }) } });

MiddlePage.test("Links both neighbours", async ({ canvas }) => {
  await expect(canvas.getByRole("link", { name: "Previous" })).toHaveAttribute("href", "/jobs");
  await expect(canvas.getByRole("link", { name: "Next" })).toHaveAttribute("href", "/jobs?page=3");
});

MiddlePage.test("Moves the focus to the position when Next reaches the last page", async ({ canvas, userEvent }) => {
  canvas.getByRole("link", { name: "Next" }).focus();
  await userEvent.keyboard("{Enter}");

  await expect(canvas.getByRole("button", { name: "Next" })).toBeDisabled();
  await expect(canvas.getByText("Page 3 of 3 · 45 jobs")).toHaveFocus();
});

MiddlePage.test(
  "Moves the focus to the position when Previous reaches the first page",
  async ({ canvas, userEvent }) => {
    canvas.getByRole("link", { name: "Previous" }).focus();
    await userEvent.keyboard("{Enter}");

    await expect(canvas.getByRole("button", { name: "Previous" })).toBeDisabled();
    await expect(canvas.getByText("Page 1 of 3 · 45 jobs")).toHaveFocus();
  }
);

MiddlePage.test("Takes no focus when nothing in the pager had it", async ({ canvas, canvasElement, userEvent }) => {
  await userEvent.click(canvas.getByRole("button", { name: "Jump to the last page" }));

  await expect(canvas.getByRole("button", { name: "Next" })).toBeDisabled();
  await expect(canvasElement.ownerDocument.body).toHaveFocus();
});

MiddlePage.test("Takes no focus after the user left the pager link", async ({ canvas, canvasElement, userEvent }) => {
  const next = canvas.getByRole("link", { name: "Next" });
  next.focus();
  next.blur();
  await userEvent.click(canvas.getByRole("button", { name: "Jump to the last page" }));

  await expect(canvas.getByRole("button", { name: "Next" })).toBeDisabled();
  await expect(canvasElement.ownerDocument.body).toHaveFocus();
});

MiddlePage.test("Leaves the focus on the control the user moved to", async ({ canvas, userEvent }) => {
  canvas.getByRole("link", { name: "Next" }).focus();
  const other = canvas.getByRole("button", { name: "Another control" });
  other.focus();
  await userEvent.click(canvas.getByRole("button", { name: "Jump to the last page" }));

  await expect(canvas.getByRole("button", { name: "Next" })).toBeDisabled();
  await expect(other).toHaveFocus();
});

export const LastPage = meta.story({ args: { params: parseJobListParams({ page: "3" }) } });

LastPage.test("Disables next and links the previous page", async ({ canvas }) => {
  await expect(canvas.getByRole("button", { name: "Next" })).toBeDisabled();
  await expect(canvas.getByRole("link", { name: "Previous" })).toHaveAttribute("href", "/jobs?page=2");
});

export const TwoPages = meta.story({ args: { total: 40 } });

TwoPages.test(
  "Moves the focus to the position at each end, there and back",
  async ({ canvas, canvasElement, userEvent }) => {
    canvas.getByRole("link", { name: "Next" }).focus();
    await userEvent.keyboard("{Enter}");

    await expect(canvas.getByRole("button", { name: "Next" })).toBeDisabled();
    await expect(canvas.getByText("Page 2 of 2 · 40 jobs")).toHaveFocus();

    canvas.getByRole("link", { name: "Previous" }).focus();
    await expect(canvasElement.ownerDocument.body).not.toHaveFocus();
    await userEvent.keyboard("{Enter}");

    await expect(canvas.getByRole("button", { name: "Previous" })).toBeDisabled();
    await expect(canvas.getByText("Page 1 of 2 · 40 jobs")).toHaveFocus();
  }
);

TwoPages.test("Keeps the focus in the pager after a mouse click onto the last page", async ({ canvas, userEvent }) => {
  await userEvent.click(canvas.getByRole("link", { name: "Next" }));

  await expect(canvas.getByRole("button", { name: "Next" })).toBeDisabled();
  await expect(canvas.getByText("Page 2 of 2 · 40 jobs")).toHaveFocus();
});

export const LongList = meta.story({ args: { params: parseJobListParams({ page: "2" }), total: 100 } });

LongList.test("Keeps the focus on the link while the move stays between the ends", async ({ canvas, userEvent }) => {
  const next = canvas.getByRole("link", { name: "Next" });
  next.focus();
  await userEvent.keyboard("{Enter}");

  await expect(canvas.getByText("Page 3 of 5 · 100 jobs")).toBeVisible();
  await expect(canvas.getByRole("link", { name: "Next" })).toBe(next);
  await expect(next).toHaveFocus();
});
