import { useEffect, useRef, useState, useEffectEvent } from "react";
import { X } from "lucide-react";

const lifetime = 4000;

export function Notice({
  text,
  error,
  undo,
  dismiss,
  className,
}: {
  text: string;
  error?: boolean;
  undo?: () => void;
  dismiss: () => void;
  className: string;
}) {
  const [paused, pause] = useState(false);
  const remaining = useRef(lifetime);
  const expire = useEffectEvent(dismiss);
  useEffect(() => {
    if (error || paused) return;
    const started = performance.now();
    const timer = window.setTimeout(() => expire(), remaining.current);
    return () => {
      clearTimeout(timer);
      remaining.current -= performance.now() - started;
    };
  }, [text, error, paused]);
  return (
    <div
      className={className}
      data-expiring={!error || undefined}
      data-paused={paused || undefined}
      style={{ "--lifetime": lifetime + "ms" } as React.CSSProperties}
      onFocus={(event) => pause(event.target.matches(":focus-visible"))}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) pause(false);
      }}
    >
      <span role={error ? "alert" : "status"}>{text}</span>
      {undo && (
        <button type="button" className="button quiet" onClick={undo}>
          撤销
        </button>
      )}
      <button
        type="button"
        className="icon-button"
        aria-label="关闭提示"
        onClick={dismiss}
      >
        <X size={16} />
      </button>
      {!error && <span className="notice-timer" aria-hidden="true" />}
    </div>
  );
}
