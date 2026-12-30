"use client";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

const STEP = 50;

/**
 * Draws a long list 50 rows at a time and adds more before the user scrolls to
 * the end. Show `items.slice(0, count)` and put `<div ref={endRef} />` after it.
 */
export function useListWindow(total: number) {
  const [count, setCount] = useState(STEP);
  const endRef = useRef<HTMLDivElement>(null);
  const more = count < total;
  useEffect(() => {
    const el = endRef.current;
    if (!more || !el) return;
    const io = new IntersectionObserver(
      (entries) => { if (entries.some((e) => e.isIntersecting)) setCount((c) => c + STEP); },
      { rootMargin: "1200px 0px" }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [more, count]);
  return { count, endRef };
}

/** True at Tailwind's `lg` width and up, so only one of two layouts has to be drawn. */
export function useIsDesktop() {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia("(min-width: 64rem)");
      m.addEventListener("change", cb);
      return () => m.removeEventListener("change", cb);
    },
    () => window.matchMedia("(min-width: 64rem)").matches,
    () => false
  );
}
