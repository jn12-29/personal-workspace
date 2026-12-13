import { useState, useCallback } from "react";

// Share the viewport observer across long trees and journal pages.
const pending = new Map<Element, () => void>();
const observer = new IntersectionObserver(
  (entries) => {
    for (const entry of entries)
      if (entry.isIntersecting) pending.get(entry.target)?.();
  },
  { rootMargin: "400px 0px", scrollMargin: "240px 0px" },
);

export function useNearby() {
  const [seen, show] = useState(false);
  const ref = useCallback(
    (node: HTMLElement | null) => {
      if (!node || seen) return;
      pending.set(node, () => show(true));
      observer.observe(node);
      return () => {
        observer.unobserve(node);
        pending.delete(node);
      };
    },
    [seen],
  );
  return { seen, ref };
}
