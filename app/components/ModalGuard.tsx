"use client";

import { useEffect } from "react";

// For every visible [aria-modal] dialog: keep Tab inside it and stop the page behind from scrolling.
function topModal(): HTMLElement | null {
  let top: HTMLElement | null = null;
  let topZ = -1;
  document.querySelectorAll<HTMLElement>('[aria-modal="true"]').forEach((el) => {
    if (el.getClientRects().length === 0) return; // e.g. an lg:hidden drawer on desktop
    let z = 0;
    for (let n: HTMLElement | null = el; n; n = n.parentElement) z = Math.max(z, Number(getComputedStyle(n).zIndex) || 0);
    if (z >= topZ) {
      top = el;
      topZ = z;
    }
  });
  return top;
}

export function ModalGuard() {
  useEffect(() => {
    let frame = 0;
    const sync = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => document.documentElement.classList.toggle("modal-open", topModal() !== null));
    };
    const trap = (e: KeyboardEvent) => {
      // a picker that handles Tab itself has already prevented it
      if (e.key !== "Tab" || e.defaultPrevented) return;
      const modal = topModal();
      if (!modal) return;
      const items = Array.from(
        modal.querySelectorAll<HTMLElement>('a[href],button,input,select,textarea,[tabindex]:not([tabindex="-1"])')
      ).filter((el) => !el.matches(":disabled") && el.getClientRects().length > 0);
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      const outside = !modal.contains(active);
      if (e.shiftKey && (outside || active === first)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (outside || active === last)) {
        e.preventDefault();
        first.focus();
      }
    };
    const observer = new MutationObserver(sync);
    observer.observe(document.body, { childList: true, subtree: true });
    window.addEventListener("resize", sync);
    window.addEventListener("keydown", trap);
    sync();
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("resize", sync);
      window.removeEventListener("keydown", trap);
      document.documentElement.classList.remove("modal-open");
    };
  }, []);
  return null;
}
