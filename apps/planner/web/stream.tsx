import { useEffect, useRef, useState } from "react";
import { request } from "./api.ts";
import { useNearby } from "./nearby.ts";

export function ContinueReading({ more }: { more: () => void }) {
  const { ref, seen } = useNearby();
  const called = useRef(false);
  useEffect(() => {
    if (seen && !called.current) {
      called.current = true;
      more();
    }
  }, [seen, more]);
  return (
    <div ref={ref} aria-hidden="true" style={{ height: 1, flexShrink: 0 }} />
  );
}

type Batch = {
  rows: unknown[];
  total: number;
  staleTotal?: number;
  pendingTotal?: number;
  records?: { rows: unknown[]; total: number };
  linkPaths?: Record<string, string>;
};
type Loaded<T> = {
  path: string;
  revision: number;
  chunks: T[];
  data: T;
  more: boolean;
};

export function useStream<T extends Batch>(
  path: string | null,
  revision: number,
  size = 50,
  delay = 0,
) {
  const [result, setResult] = useState<Loaded<T>>();
  const [error, setError] = useState(false),
    [loading, setLoading] = useState(false);
  const [requested, setRequested] = useState({ path, count: 1 });
  const [attempt, retry] = useState(0);
  const cached = useRef<Loaded<T>>(undefined);
  const count = requested.path === path ? requested.count : 1;
  useEffect(() => {
    setError(false);
    setLoading(false);
    if (requested.path !== path) setRequested({ path, count: 1 });
    if (!path) return;
    const url = path;
    const controller = new AbortController();
    const spinner = setTimeout(() => setLoading(true), 150);
    async function load() {
      const previous = cached.current;
      const chunks =
        previous?.path === url && previous.revision === revision
          ? [...previous.chunks]
          : [];
      try {
        function hasMore() {
          const part = chunks.at(-1);
          return (
            !part ||
            chunks.length * size <
              Math.max(
                part.total,
                part.records?.total ?? 0,
                part.staleTotal ?? 0,
                part.pendingTotal ?? 0,
              )
          );
        }
        while (chunks.length < count && hasMore()) {
          const offset = chunks.length * size;
          const part = await request<T>(
            url + (url.includes("?") ? "&" : "?") + "offset=" + offset,
            { signal: controller.signal },
          );
          if (controller.signal.aborted) return;
          chunks.push(part);
        }
        const first = chunks[0];
        const data = { ...first, rows: chunks.flatMap((c) => c.rows) };
        if (first.records)
          data.records = {
            ...first.records,
            rows: chunks.flatMap((c) => c.records?.rows ?? []),
          };
        if (first.linkPaths)
          data.linkPaths = Object.assign({}, ...chunks.map((c) => c.linkPaths));
        cached.current = { path: url, revision, chunks, data, more: hasMore() };
        setResult(cached.current);
      } catch {
        if (!controller.signal.aborted) setError(true);
      } finally {
        clearTimeout(spinner);
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    const timer = setTimeout(() => void load(), count === 1 ? delay : 0);
    return () => {
      controller.abort();
      clearTimeout(timer);
      clearTimeout(spinner);
    };
  }, [path, revision, size, count, attempt]);
  const current = result?.path === path ? result : undefined;
  return {
    data: current?.data,
    chunks: current?.chunks,
    loading,
    error,
    retry: () => retry((n) => n + 1),
    tail:
      current?.more &&
      current.revision === revision &&
      !error &&
      current.chunks.length === count ? (
        <ContinueReading
          key={path + ":" + count}
          more={() => setRequested({ path, count: count + 1 })}
        />
      ) : null,
  };
}
