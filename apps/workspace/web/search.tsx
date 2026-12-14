import { useState, useEffect } from "react";
import { Search } from "lucide-react";
import { note, plan } from "./layout.ts";
import type { search } from "../server/queries.ts";

const labels = { item: "事项", record: "随想", note: "笔记" };
export function WorkspaceSearch({ open }: { open: (key: string) => void }) {
  const [text, setText] = useState("");
  const [results, setResults] = useState<ReturnType<typeof search>>();
  const [error, setError] = useState(false);
  const q = text.trim();
  useEffect(() => {
    if (!q) return;
    const abort = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(
          "/api/search/workspace?q=" + encodeURIComponent(q),
          { signal: abort.signal },
        );
        if (!res.ok) throw Error();
        const data = await res.json();
        if (!abort.signal.aborted) setResults(data);
      } catch {
        if (!abort.signal.aborted) setError(true);
      }
    }, 180);
    return () => {
      clearTimeout(timer);
      abort.abort();
    };
  }, [q]);
  function change(value: string) {
    if (value.trim() !== q) {
      setError(false);
      setResults(undefined);
    }
    setText(value);
  }
  return (
    <section className="workspace-search">
      <label>
        <Search aria-hidden="true" />
        <input
          type="search"
          aria-label="搜索工作区"
          placeholder="搜索事项、随想和笔记"
          value={text}
          onChange={(e) => change(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") change("");
          }}
        />
      </label>
      {q && (
        <div aria-live="polite">
          {error ? (
            <p>无法搜索，请重新输入。</p>
          ) : !results ? (
            <p className="delayed-status">正在搜索…</p>
          ) : !results.length ? (
            <p>没有匹配的内容。</p>
          ) : (
            results.map(({ kind, id, title }) => (
              <button
                className="line"
                key={kind + id}
                onClick={() =>
                  open(
                    kind === "note"
                      ? note(id)
                      : kind === "record"
                        ? plan({ view: "inbox", record: id })
                        : plan({ view: "tree", item: id }),
                  )
                }
              >
                <small>{labels[kind]}</small>
                <span>{title}</span>
              </button>
            ))
          )}
        </div>
      )}
    </section>
  );
}
