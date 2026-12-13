import "./sort.css";
import {
  useId,
  useLayoutEffect,
  useRef,
  useEffect,
  type PointerEvent,
  type KeyboardEvent,
} from "react";

export type Placement = { id: string; target: string; after: boolean };

export function rearrange<T>(
  list: T[],
  { id, target, after }: Placement,
  key: (entry: T) => string,
) {
  const from = list.findIndex((item) => key(item) === id);
  const to = list.findIndex((item) => key(item) === target);
  if (from < 0 || to < 0 || from === to) return list;
  const index = to + Number(after) - Number(from < to);
  if (index === from) return list;
  const copy = list.slice();
  copy.splice(index, 0, ...copy.splice(from, 1));
  return copy;
}

export function useSort(
  move: (placement: Placement) => void,
  horizontal = false,
) {
  const group = useId();
  const latest = useRef(move);
  useLayoutEffect(() => {
    latest.current = move;
  }, [move]);
  const gesture = useRef<(() => void) | null>(null);
  const swallow = useRef(false);
  useEffect(() => () => gesture.current?.(), []);
  const direction = horizontal ? "左右" : "上下";
  function start(e: PointerEvent<HTMLElement>) {
    if (!e.isPrimary || e.button !== 0 || gesture.current) return;
    swallow.current = false;
    const handle = e.currentTarget;
    if (
      horizontal &&
      e.pointerType === "touch" &&
      !(e.target as Element).closest("svg")
    )
      return;
    const row = handle.closest<HTMLElement>("[data-sort-key]")!;
    const id = row.dataset.sortKey!;
    const x = e.clientX,
      y = e.clientY,
      pointer = e.pointerId;
    const scroller = horizontal
      ? row.parentElement!
      : (row.closest<HTMLElement>(".ws-side,.pane") ??
        document.scrollingElement!);
    let active = false,
      mark: HTMLElement | undefined,
      frame = 0,
      px = x,
      py = y;
    function find() {
      const hit = document
        .elementFromPoint(px, py)
        ?.closest<HTMLElement>("[data-sort-key]");
      if (
        !hit ||
        hit.dataset.sortGroup !== row.dataset.sortGroup ||
        hit === row
      )
        return;
      const rect = hit.getBoundingClientRect();
      const after = horizontal
        ? px > rect.left + rect.width / 2
        : py > rect.top + rect.height / 2;
      return { hit, after };
    }
    function paint() {
      frame = 0;
      const target = find();
      if (mark && mark !== target?.hit) delete mark.dataset.insert;
      mark = target?.hit;
      if (target) target.hit.dataset.insert = target.after ? "after" : "before";
      const box =
        scroller === document.scrollingElement
          ? { top: 0, left: 0, right: innerWidth, bottom: innerHeight }
          : scroller.getBoundingClientRect();
      const coord = horizontal ? px : py,
        min = horizontal ? box.left : box.top,
        max = horizontal ? box.right : box.bottom;
      const speed = coord < min + 32 ? -10 : coord > max - 32 ? 10 : 0;
      if (speed && coord >= min && coord <= max) {
        scroller.scrollBy(horizontal ? speed : 0, horizontal ? 0 : speed);
        frame = requestAnimationFrame(paint);
      }
    }
    function drag(event: globalThis.PointerEvent) {
      if (event.pointerId !== pointer) return;
      px = event.clientX;
      py = event.clientY;
      if (!active) {
        if (Math.hypot(px - x, py - y) < 6) return;
        active = true;
        swallow.current = true;
        row.dataset.sorting = "";
      }
      if (!frame) frame = requestAnimationFrame(paint);
    }
    function finish(event: globalThis.PointerEvent) {
      if (event.pointerId !== pointer) return;
      px = event.clientX;
      py = event.clientY;
      const target = active && find();
      cancel();
      if (target)
        latest.current({
          id,
          target: target.hit.dataset.sortKey!,
          after: target.after,
        });
    }
    function escape(event: globalThis.KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      cancel();
    }
    function cancel() {
      gesture.current = null;
      cancelAnimationFrame(frame);
      delete row.dataset.sorting;
      if (mark) delete mark.dataset.insert;
      handle.removeEventListener("pointermove", drag);
      handle.removeEventListener("pointerup", finish);
      handle.removeEventListener("lostpointercapture", cancel);
      handle.removeEventListener("pointercancel", cancel);
      window.removeEventListener("keydown", escape, true);
      window.removeEventListener("blur", cancel);
      if (handle.hasPointerCapture(pointer))
        handle.releasePointerCapture(pointer);
    }
    gesture.current = cancel;
    handle.setPointerCapture(pointer);
    handle.addEventListener("pointermove", drag);
    handle.addEventListener("pointerup", finish);
    handle.addEventListener("lostpointercapture", cancel);
    handle.addEventListener("pointercancel", cancel);
    window.addEventListener("keydown", escape, true);
    window.addEventListener("blur", cancel);
  }
  return {
    move,
    row: (id: string, scope = "") => ({
      "data-sort-key": id,
      "data-sort-group": group + scope,
      "data-sort-axis": horizontal ? "x" : "y",
    }),
    handle: (ids: string[], id: string) => ({
      "data-sort-handle": horizontal ? "tab" : "grip",
      "aria-description": "拖动排序，也可按 Alt 加" + direction + "方向键移动",
      onPointerDown: start,
      onClickCapture: (e: React.MouseEvent) => {
        if (swallow.current && e.detail) {
          e.preventDefault();
          e.stopPropagation();
          swallow.current = false;
        }
      },
      onKeyDown: (e: KeyboardEvent) => {
        if (!e.altKey || e.nativeEvent.isComposing) return;
        const keys = horizontal
          ? ["ArrowLeft", "ArrowRight"]
          : ["ArrowUp", "ArrowDown"];
        const index = keys.indexOf(e.key);
        if (index < 0) return;
        e.preventDefault();
        e.stopPropagation();
        const target = ids[ids.indexOf(id) + (index === 1 ? 1 : -1)];
        if (target) move({ id, target, after: index === 1 });
      },
    }),
  };
}
