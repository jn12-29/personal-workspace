import { useCallback, useRef, type PointerEvent } from "react";

const clamp = (n: number) => Math.min(68, Math.max(32, n));

export function Divider({
  ratio,
  commit,
}: {
  ratio: number;
  commit: (n: number) => void;
}) {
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
    area.style.gridTemplateColumns = columns(save ? gesture.value : ratio);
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
    divider.parentElement!.style.gridTemplateColumns = columns(value);
    divider.setAttribute("aria-valuenow", String(Math.round(value)));
  }
  return (
    <div
      ref={attach}
      role="separator"
      tabIndex={0}
      className="divider"
      aria-label="调整分屏宽度"
      aria-orientation="vertical"
      aria-valuenow={Math.round(ratio)}
      aria-valuemin={32}
      aria-valuemax={68}
      title="拖动调整宽度，双击均分，Esc 取消拖动"
      onBlur={(e) => finish(e.currentTarget, false)}
      onDoubleClick={() => commit(50)}
      onKeyDown={(e) => {
        if (e.key === "Escape" && drag.current) {
          e.preventDefault();
          e.stopPropagation();
          finish(e.currentTarget, false);
          return;
        }
        if (drag.current) return;
        const step = e.shiftKey ? 10 : 3;
        const values: Record<string, number> = {
          ArrowLeft: ratio - step,
          ArrowRight: ratio + step,
          Home: 32,
          End: 68,
          Enter: 50,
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
          width: area.clientWidth - el.offsetWidth,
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

export const columns = (ratio: number) =>
  ratio + "fr 5px " + (100 - ratio) + "fr";
