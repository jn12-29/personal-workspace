import { useCallback, useRef, type PointerEvent } from "react";

export function Divider({
  ratio,
  sidebar = false,
  minimum = 32,
  commit,
}: {
  ratio: number;
  sidebar?: boolean;
  minimum?: number;
  commit: (n: number) => void;
}) {
  const min = sidebar ? 216 : minimum,
    max = sidebar ? 400 : 100 - minimum;
  const reset = sidebar ? defaultSidebar : 50;
  const clamp = (n: number) => Math.min(max, Math.max(min, n));
  function preview(area: HTMLElement, value: number) {
    if (sidebar) area.style.setProperty("--sidebar", value + "px");
    else area.style.gridTemplateColumns = columns(value);
  }
  const drag = useRef<{
    id: number;
    start: number;
    width: number;
    value: number;
  } | null>(null);
  const attach = useCallback((element: HTMLDivElement | null) => {
    if (!element) return;
    const area = element.parentElement!;
    return () => {
      delete area.dataset.resizing;
      drag.current = null;
    };
  }, []);
  function finish(element: HTMLDivElement, save: boolean) {
    const gesture = drag.current;
    if (!gesture) return;
    drag.current = null;
    const area = element.parentElement!;
    delete area.dataset.resizing;
    preview(area, save ? gesture.value : ratio);
    if (element.hasPointerCapture(gesture.id))
      element.releasePointerCapture(gesture.id);
    element.setAttribute(
      "aria-valuenow",
      String(Math.round(save ? gesture.value : ratio)),
    );
    if (save) commit(gesture.value);
  }
  function move(event: PointerEvent<HTMLDivElement>) {
    const gesture = drag.current;
    if (!gesture || event.pointerId !== gesture.id) return;
    const value = clamp(
      ratio + ((event.clientX - gesture.start) * 100) / gesture.width,
    );
    if (gesture.value === value) return;
    gesture.value = value;
    const divider = event.currentTarget;
    preview(divider.parentElement!, value);
    divider.setAttribute("aria-valuenow", String(Math.round(value)));
  }
  return (
    <div
      ref={attach}
      role="separator"
      tabIndex={0}
      className={sidebar ? "divider side-divider" : "divider"}
      aria-label={sidebar ? "调整侧栏宽度" : "调整分屏宽度"}
      aria-orientation="vertical"
      aria-valuenow={Math.round(ratio)}
      aria-valuemin={min}
      aria-valuemax={max}
      title="拖动调整宽度，双击恢复默认，Esc 取消拖动"
      onBlur={(e) => finish(e.currentTarget, false)}
      onDoubleClick={() => commit(reset)}
      onKeyDown={(e) => {
        if (e.key === "Escape" && drag.current) {
          e.preventDefault();
          e.stopPropagation();
          finish(e.currentTarget, false);
          return;
        }
        if (drag.current) return;
        const step = sidebar ? (e.shiftKey ? 64 : 16) : e.shiftKey ? 10 : 3;
        const values: Record<string, number> = {
          ArrowLeft: ratio - step,
          ArrowRight: ratio + step,
          Home: min,
          End: max,
          Enter: reset,
        };
        if (Object.hasOwn(values, e.key)) {
          e.preventDefault();
          commit(clamp(values[e.key]));
        }
      }}
      onPointerDown={(e) => {
        if (!e.isPrimary || e.button !== 0) return;
        const el = e.currentTarget;
        const area = el.parentElement!;
        drag.current = {
          id: e.pointerId,
          start: e.clientX,
          width: sidebar ? 100 : area.clientWidth - el.offsetWidth,
          value: ratio,
        };
        el.focus({ preventScroll: true });
        el.setPointerCapture(e.pointerId);
        area.dataset.resizing = "";
      }}
      onPointerMove={move}
      onPointerUp={(e) => {
        if (e.pointerId === drag.current?.id) {
          move(e);
          finish(e.currentTarget, true);
        }
      }}
      onLostPointerCapture={(e) => {
        if (e.pointerId === drag.current?.id) finish(e.currentTarget, false);
      }}
      onPointerCancel={(e) => {
        if (e.pointerId === drag.current?.id) finish(e.currentTarget, false);
      }}
    />
  );
}

export const defaultSidebar = 256;
export const columns = (ratio: number) =>
  "minmax(320px," + ratio + "fr) 5px minmax(320px," + (100 - ratio) + "fr)";
