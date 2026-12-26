"use client";

import * as React from "react";

/**
 * The root of the jobs list in every state. A refresh can remove the focused element (a row under a failed load, Retry
 * after a recovery), which drops the focus to `body`; the list then takes it, so it stays where the user was. Keep it
 * mounted: one that unmounts with the element cannot do that.
 */
export function JobListFocus({ children }: { children: React.ReactNode }) {
  const list = React.useRef<HTMLElement>(null);
  /** The focused element of the list. React sends no `blur` for one it removes itself, so a removed one stays here. */
  const focused = React.useRef<Element>(null);

  function rememberFocus(event: React.FocusEvent) {
    focused.current = event.target;
  }

  /** A window that loses the focus blurs the element too, which stays the active one. */
  function forgetFocus(event: React.FocusEvent) {
    if (document.activeElement !== event.target) {
      focused.current = null;
    }
  }

  /** After the children's effects, so `JobPager` has moved the focus by now. Without scrolling: nobody asked to move. */
  React.useLayoutEffect(() => {
    const element = focused.current;
    if (element === null || element.isConnected) {
      return;
    }
    focused.current = null;
    if (document.activeElement === document.body) {
      list.current?.focus({ preventScroll: true });
    }
  });

  return (
    <section
      aria-label="Job list"
      className="focus-visible:ring-ring flex flex-col gap-6 rounded-md focus-visible:ring-2 focus-visible:outline-none"
      onBlur={forgetFocus}
      onFocus={rememberFocus}
      ref={list}
      tabIndex={-1}
    >
      {children}
    </section>
  );
}
