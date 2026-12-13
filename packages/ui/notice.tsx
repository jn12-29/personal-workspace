import { useEffect, useState, useEffectEvent } from "react";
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
  const expire = useEffectEvent(dismiss);
  useEffect(() => {
    if (error || paused) return;
    const timer = window.setTimeout(() => expire(), lifetime);
    return () => clearTimeout(timer);
  }, [text, error, paused]);
  return (
    <div
      className={className}
      data-expiring={(!error && !paused) || undefined}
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
      {!paused && !error && (
        <span className="notice-timer" aria-hidden="true" />
      )}
    </div>
  );
}
