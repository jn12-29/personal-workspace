import { useWorkspace } from "../../planner/web/workspace.ts";
import { useSearch } from "../../../packages/ui/search.ts";
import { useState } from "react";
import { Search } from "lucide-react";
import { note, plan } from "./layout.ts";
import type { search } from "../server/queries.ts";

const labels = { item: "事项", record: "随想", note: "笔记" };
export function WorkspaceSearch({ open }: { open: (key: string) => void }) {
  const { revision } = useWorkspace();
  const [text, setText] = useState("");
  const [composing, compose] = useState(false);
  const { results, failure, pending, retry, submit } = useSearch<
    ReturnType<typeof search>[number]
  >(
    text,
    composing,
    async (q, signal) => {
      const res = await fetch(
        "/api/search/workspace?q=" + encodeURIComponent(q),
        { signal },
      );
      if (!res.ok) throw Error();
      return res.json();
    },
    visit,
    String(revision),
  );
  function visit({ kind, id }: ReturnType<typeof search>[number]) {
    open(
      kind === "note"
        ? note(id)
        : kind === "record"
          ? plan({ view: "inbox", record: id })
          : plan({ view: "tree", item: id }),
    );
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
          onCompositionStart={() => compose(true)}
          onCompositionEnd={() => compose(false)}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing || e.keyCode === 229) return;
            if (e.key === "Escape") setText("");
            if (e.key === "Enter") submit(e.currentTarget);
          }}
        />
      </label>
      {!!text.trim() && (
        <div aria-live="polite" aria-busy={pending && !failure}>
          {failure ? (
            <p role="alert">
              {failure} <button onClick={retry}>重试</button>
            </p>
          ) : !results?.length ? (
            pending ? (
              <p className="delayed-status">正在搜索…</p>
            ) : (
              <p>没有匹配的内容。</p>
            )
          ) : (
            results.map((result) => (
              <button
                className="line"
                disabled={pending}
                key={result.kind + result.id}
                onClick={() => visit(result)}
              >
                <small>
                  {result.kind === "record" && result.archived
                    ? "已封存"
                    : labels[result.kind]}
                </small>
                <span>{result.title}</span>
              </button>
            ))
          )}
        </div>
      )}
    </section>
  );
}
