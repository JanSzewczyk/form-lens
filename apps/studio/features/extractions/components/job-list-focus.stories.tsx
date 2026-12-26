import * as React from "react";
import { expect, waitFor } from "storybook/test";
import preview from "~/.storybook/preview";

import { JobListFocus } from "./job-list-focus";

/**
 * Stands for a state of the list that removes the link. A test presses the button with `element.click()`, which, unlike
 * `userEvent`, leaves the focus where it is.
 */
function RemovableLink() {
  const [isShown, setShown] = React.useState(true);

  return (
    <>
      <p>Outside the list</p>
      <button onClick={() => setShown(false)} type="button">
        Remove the link
      </button>
      <JobListFocus>
        {isShown ? <a href="#job">invoice.pdf</a> : null}
        <p>Inside the list</p>
      </JobListFocus>
    </>
  );
}

const meta = preview.meta({
  args: { children: null },
  component: JobListFocus,
  render: () => <RemovableLink />,
  title: "Features/Extractions/Job List Focus"
});

export const FocusedLink = meta.story({});

/** Removes the link and waits until React has committed that. */
async function removeLink(button: HTMLElement, link: HTMLElement) {
  button.click();
  await waitFor(() => expect(link).not.toBeInTheDocument());
}

FocusedLink.test("Takes the focus when the focused element is removed", async ({ canvas }) => {
  const link = canvas.getByRole("link", { name: "invoice.pdf" });
  link.focus();

  await removeLink(canvas.getByRole("button", { name: "Remove the link" }), link);

  await expect(canvas.getByRole("region", { name: "Job list" })).toHaveFocus();
});

FocusedLink.test("Leaves the focus alone after the user clicked outside the list", async ({ canvas, userEvent }) => {
  const link = canvas.getByRole("link", { name: "invoice.pdf" });
  link.focus();
  await userEvent.click(canvas.getByText("Outside the list"));

  await removeLink(canvas.getByRole("button", { name: "Remove the link" }), link);

  await expect(document.body).toHaveFocus();
});

FocusedLink.test("Keeps track of the element while the window is not focused", async ({ canvas }) => {
  const link = canvas.getByRole("link", { name: "invoice.pdf" });
  link.focus();
  /** What a window losing the focus sends: the blur, with the element still the active one. */
  link.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));

  await removeLink(canvas.getByRole("button", { name: "Remove the link" }), link);

  await expect(canvas.getByRole("region", { name: "Job list" })).toHaveFocus();
});
