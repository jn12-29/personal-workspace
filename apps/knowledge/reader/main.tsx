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
    [error, setError] = useState("");
  const [, kind, id] = location.pathname.split("/");
  useEffect(() => {
    const c = new AbortController();
    fetch("/catalog?q=" + encodeURIComponent(q), { signal: c.signal })
      .then((r) => r.json())
      .then(setCatalog)
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      });
    return () => c.abort();
  }, [q]);
  useEffect(() => {
    if (id)
      fetch("/read/" + kind + "/" + id)
        .then((r) => {
          if (!r.ok) throw Error("该内容已撤回");
          return r.json();
        })
        .then(kind === "t" ? setTopic : setArticle)
        .catch((e) => setError(e.message));
  }, [id, kind]);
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
      {error && <p role="alert">{error}</p>}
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
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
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
            {!catalog.articles.length && <p>暂无公开文章</p>}
          </section>
        </>
      ) : null}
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
