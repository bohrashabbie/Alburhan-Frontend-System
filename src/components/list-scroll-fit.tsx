"use client";

import { useEffect } from "react";

/**
 * Sizes every `.list-scroll` table box to end above the window's bottom, so its left-right slider
 * is on screen without scrolling the page down. Boxes that appear later (data loading, a new page)
 * are picked up as they arrive.
 */
export function ListScrollFit() {
  useEffect(() => {
    let frame = 0;
    const fit = () => {
      frame = 0;
      document.querySelectorAll<HTMLElement>(".list-scroll").forEach((box) => {
        const top = box.getBoundingClientRect().top + window.scrollY;
        const room = Math.max(320, window.innerHeight - Math.min(top, window.innerHeight * 0.55) - 28);
        const value = `${Math.round(room)}px`;
        if (box.style.maxHeight !== value) box.style.maxHeight = value;
      });
    };
    const later = () => {
      if (!frame) frame = requestAnimationFrame(fit);
    };
    later();
    const watcher = new MutationObserver(later);
    watcher.observe(document.body, { childList: true, subtree: true });
    window.addEventListener("resize", later);
    return () => {
      watcher.disconnect();
      window.removeEventListener("resize", later);
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);
  return null;
}
