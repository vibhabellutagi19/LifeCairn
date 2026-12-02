"use client";

import { useEffect } from "react";

/** In-page links to a collapsed section (#snapshot, #deposit-3) also open it. */
export function OpenOnHash() {
  useEffect(() => {
    const open = (hash: string) => {
      if (hash.length < 2) return;
      const target = document.getElementById(hash.slice(1));
      const details = target instanceof HTMLDetailsElement ? target : target?.querySelector("details");
      // Only a section that is itself one collapsible, not a card holding several.
      if (details && (details === target || details.parentElement === target)) details.open = true;
    };
    // A click rather than hashchange: the same link can be used twice in a row.
    const onClick = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest('a[href^="#"]') : null;
      if (link) open(link.getAttribute("href") ?? "");
    };
    open(window.location.hash);
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);
  return null;
}
