import { useEffect, useEffectEvent, useRef, useState } from "react";

// Keep the last list in place while typing. Only the current query can open a hit.
export function useSearch<T>(
  text: string,
  composing: boolean,
  load: (query: string, signal: AbortSignal) => Promise<T[]>,
  open: (row: T) => void,
  revision = "",
) {
  const query = text.trim();
  const fetchRows = useEffectEvent(load);
  const visit = useEffectEvent(open);
  const submitted = useRef<HTMLInputElement | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{
    query: string;
    revision: string;
    rows: T[];
  }>();
  const [failure, fail] = useState("");
  useEffect(() => {
    fail("");
    submitted.current = null;
    if (!query) {
      setResult(undefined);
      return;
    }
    if (composing) return;
    const controller = new AbortController();
    const { signal } = controller;
    const timer = setTimeout(async () => {
      try {
        const rows = await fetchRows(query, signal);
        if (signal.aborted) return;
        setResult({ query, revision, rows });
        if (rows.length && submitted.current?.matches(":focus")) visit(rows[0]);
        submitted.current = null;
      } catch {
        if (!signal.aborted) fail("搜索失败");
      }
    }, 150);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, composing, revision, attempt]);
  const pending =
    composing || result?.query !== query || result.revision !== revision;
  return {
    results: result?.rows,
    pending,
    submit(input: HTMLInputElement) {
      if (!query || composing) return;
      if (failure) setAttempt((n) => n + 1);
      else if (pending) submitted.current = input;
      else if (result?.rows.length) open(result.rows[0]);
    },
    failure,
    retry: () => setAttempt((n) => n + 1),
  };
}
