import { useLayoutEffect, useRef } from "react";

// Read positions as a batch. Only animate visible siblings, never the scroller.
export function useListMotion(order: unknown, horizontal = false) {
  const container = useRef<HTMLDivElement>(null);
  const previous = useRef(new Map<HTMLElement, number>());
  const width = useRef(0);
  useLayoutEffect(() => {
    const list = container.current;
    if (!list || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const before = previous.current;
    const rows = Array.from(list.children) as HTMLElement[];
    if (
      before.size === rows.length &&
      Array.from(before.keys()).every((row, i) => row === rows[i])
    )
      return;
    const currentWidth = list.offsetWidth;
    if (!currentWidth) {
      before.clear();
      return;
    }
    if (currentWidth !== width.current) before.clear();
    width.current = currentWidth;
    const positions = new Map(
      rows.map((row) => [row, horizontal ? row.offsetLeft : row.offsetTop]),
    );
    previous.current = positions;
    if (!before.size) return;
    const bounds = list.getBoundingClientRect();
    const start = horizontal ? bounds.left - list.scrollLeft : bounds.top;
    const end = horizontal ? innerWidth : innerHeight;
    const style = getComputedStyle(document.documentElement);
    const duration = parseFloat(style.getPropertyValue("--layout"));
    const easing = style.getPropertyValue("--out").trim();
    const changes = [];
    for (const [row, position] of positions) {
      if (position + start < -100 || position + start > end + 100) continue;
      const old = before.get(row);
      if (old === position) continue;
      const active = row.getAnimations().find((a) => a.id === "list-position");
      const matrix = active && new DOMMatrix(getComputedStyle(row).transform);
      const shift = matrix ? (horizontal ? matrix.m41 : matrix.m42) : 0;
      changes.push({
        row,
        active,
        delta: old === undefined ? null : old - position + shift,
      });
    }
    for (const { row, active, delta } of changes) {
      active?.cancel();
      if (delta === 0 || (horizontal && delta === null)) continue;
      row.animate(
        delta === null || Math.abs(delta) > end
          ? [{ opacity: 0.45 }, { opacity: 1 }]
          : [
              {
                transform:
                  (horizontal ? "translateX(" : "translateY(") + delta + "px)",
              },
              { transform: "none" },
            ],
        { id: "list-position", duration, easing },
      );
    }
  }, [order, horizontal]);
  return container;
}
