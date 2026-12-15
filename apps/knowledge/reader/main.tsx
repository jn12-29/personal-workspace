import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { MarkdownView } from "../web/markdown.tsx";
import "../web/styles.css";
type Entry = { id: string; title: string; parent?: string | null };
type Article = Entry & {
  body: string;
  related: string[];
  files: { id: string; name: string }[];
};
function Reader() {
  const [catalog, setCatalog] = useState<{
    articles: Entry[];
    topics: Entry[];
  }>({ articles: [], topics: [] });
  const [article, setArticle] = useState<Article>(),
    [topic, setTopic] = useState<Entry & { members: Entry[] }>(),
    [q, setQ] = useState(""),
    [composing, compose] = useState(false),
    [pending, wait] = useState(true),
    [attempt, retry] = useState(0),
    [error, setError] = useState("");
  const [, kind, id] = location.pathname.split("/");
  useEffect(() => {
    if (kind === "t" || composing) return;
    const c = new AbortController();
    wait(true);
    setError("");
    const timer = setTimeout(
      async () => {
        try {
          const r = await fetch("/catalog?q=" + encodeURIComponent(q.trim()), {
            signal: c.signal,
          });
          if (!r.ok) throw Error("目录暂时无法加载");
          setCatalog(await r.json());
        } catch {
          if (!c.signal.aborted && !id) setError("目录暂时无法加载");
        } finally {
          if (!c.signal.aborted) wait(false);
        }
      },
      q ? 150 : 0,
    );
    return () => {
      clearTimeout(timer);
      c.abort();
    };
  }, [q, kind, id, composing, attempt]);
  useEffect(() => {
    if (!id) return;
    const c = new AbortController();
    setError("");
    fetch("/read/" + kind + "/" + id, { signal: c.signal })
      .then((r) => {
        if (!r.ok)
          throw Error(r.status === 404 ? "该内容已撤回" : "内容暂时无法加载");
        return r.json();
      })
      .then(kind === "t" ? setTopic : setArticle)
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      });
    return () => c.abort();
  }, [id, kind, attempt]);
  function nav(parent: string | null): React.ReactNode {
    return (
      <ul>
        {topic?.members
          .filter((m) => m.parent === parent)
          .map((m) => (
            <li key={m.id}>
              <a href={"/n/" + m.id + "?topic=" + topic.id}>{m.title}</a>
              {nav(m.id)}
            </li>
          ))}
      </ul>
    );
  }
  const topicId = new URLSearchParams(location.search).get("topic");
  return (
    <main className="reader">
      <header>
        <a href="/">公开知识库</a>
        {topicId && <a href={"/t/" + encodeURIComponent(topicId)}>专题目录</a>}
      </header>
      {error && (
        <p role="alert">
          {error} <button onClick={() => retry((n) => n + 1)}>重试</button>
        </p>
      )}
      {article ? (
        <article>
          <h1>{article.title}</h1>
          <MarkdownView body={article.body} />
          {article.files.map((f) => (
            <p key={f.id}>
              <a href={"/a/" + f.id}>{f.name}</a>
            </p>
          ))}
          {article.related.length > 0 && <h2>关联知识</h2>}
          {article.related.map((id) => (
            <p key={id}>
              <a href={"/n/" + id}>
                {catalog.articles.find((a) => a.id === id)?.title ?? "阅读笔记"}
              </a>
            </p>
          ))}
        </article>
      ) : topic ? (
        <>
          <h1>{topic.title}</h1>
          {nav(null)}
        </>
      ) : !id ? (
        <>
          <h1>公开知识库</h1>
          <input
            aria-label="搜索公开知识"
            placeholder="搜索文章"
            type="search"
            onCompositionStart={() => compose(true)}
            onCompositionEnd={() => compose(false)}
            value={q}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing || e.keyCode === 229) return;
              if (e.key === "Escape") setQ("");
              if (e.key === "Enter" && !pending && !error)
                document
                  .querySelector<HTMLAnchorElement>(".reader section a")
                  ?.click();
            }}
            onChange={(e) => setQ(e.target.value)}
          />
          <div aria-busy={pending || composing}>
            {pending && !error && !composing && (
              <p role="status" className="delayed-status catalog-pending">
                正在查找…
              </p>
            )}
            {catalog.topics.length > 0 && (
              <section>
                <h2>专题</h2>
                {catalog.topics.map((t) => (
                  <p key={t.id}>
                    <a href={"/t/" + t.id}>{t.title}</a>
                  </p>
                ))}
              </section>
            )}
            <section>
              <h2>文章</h2>
              {catalog.articles.map((n) => (
                <p key={n.id}>
                  <a href={"/n/" + n.id}>{n.title}</a>
                </p>
              ))}
              {!catalog.articles.length && !pending && !composing && !error && (
                <p>{q.trim() ? "没有匹配的文章" : "暂无公开文章"}</p>
              )}
            </section>
          </div>
        </>
      ) : error ? null : (
        <p className="delayed-status" role="status">
          正在打开…
        </p>
      )}
    </main>
  );
}
const PdfReader = React.lazy(() => import("../web/pdf.tsx"));
createRoot(document.getElementById("root")!).render(
  location.pathname.startsWith("/pdf/") ? (
    <React.Suspense fallback={<p>正在打开 PDF</p>}>
      <PdfReader />
    </React.Suspense>
  ) : (
    <Reader />
  ),
);
