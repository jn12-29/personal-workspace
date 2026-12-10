import type { DatabaseSync } from "node:sqlite";
import { z } from "zod";
import { id, conflict, missing, type Notes } from "../shared/model.ts";
import { live } from "./domain.ts";
import { publicMarkdown } from "./links.ts";

export const publication = z.strictObject({
  id,
  kind: z.enum(["article", "topic"]),
  title: z.string().trim().min(1).max(500),
  members: z
    .array(
      z.strictObject({
        id,
        parent: id.nullable().default(null),
        assets: z.array(id).default([]),
      }),
    )
    .min(1),
});
type Input = z.infer<typeof publication>;
interface Article {
  id: string;
  title: string;
  body: string;
  version: number;
  assets: string[];
  related: string[];
}
interface Release extends Input {
  articles: Article[];
  at: string;
  revision: number;
}
export function releases(db: DatabaseSync): Release[] {
  return db
    .prepare("SELECT data FROM releases ORDER BY rowid")
    .all()
    .map((r) => JSON.parse(String(r.data)));
}
function snapshot(notes: Notes, p: Input, v: number): Release {
  if (
    p.kind === "article" &&
    (p.members.length !== 1 || p.members[0].id !== p.id)
  )
    conflict("单篇发布使用笔记 ID");
  if (p.kind === "topic" && notes.has(p.id)) conflict("专题使用独立 ID");
  const seen = new Set<string>();
  const articles = p.members.map((m) => {
    const n = live(notes, m.id);
    if (
      seen.has(m.id) ||
      (m.parent &&
        (!seen.has(m.parent) || !n.branches.some((b) => b.parent === m.parent)))
    )
      conflict("专题目录需按父子顺序选择已有归属");
    seen.add(m.id);
    if (m.assets.some((id) => !n.attachments.includes(id)))
      conflict("只能发布已归属本笔记的附件");
    return {
      id: n.id,
      title: n.title,
      body: n.body,
      assets: m.assets,
      version: n.version,
      related: n.attributes.flatMap((a) =>
        a.type === "relation" ? [a.target] : [],
      ),
    };
  });
  return { ...p, articles, at: new Date().toISOString(), revision: v };
}
export function rebuildPublic(db: DatabaseSync) {
  const all = releases(db).sort((a, b) => a.revision - b.revision);
  const articles = new Map(
    all.flatMap((r) => r.articles.map((a) => [a.id, a] as const)),
  );
  const ids = new Set(articles.keys());
  db.exec(
    "DELETE FROM public.articles; DELETE FROM public.topics; DELETE FROM public.assets",
  );
  const put = db.prepare("INSERT INTO public.articles VALUES(?,?)");
  for (const a of articles.values()) {
    const body = publicMarkdown(a.body, ids, new Set(a.assets)).body;
    put.run(
      a.id,
      JSON.stringify({
        ...a,
        body,
        related: a.related.filter((id) => ids.has(id)),
      }),
    );
    for (const id of a.assets)
      db.prepare(
        "INSERT OR IGNORE INTO public.assets SELECT * FROM main.blobs WHERE id=?",
      ).run(id);
  }
  for (const r of all)
    if (r.kind === "topic") {
      const members = r.members.map(({ id, parent }) => ({
        id,
        parent,
        title: articles.get(id)!.title,
      }));
      db.prepare("INSERT INTO public.topics VALUES(?,?)").run(
        r.id,
        JSON.stringify({ id: r.id, title: r.title, members }),
      );
    }
}
export function publish(db: DatabaseSync, notes: Notes, p: Input, v: number) {
  const release = snapshot(notes, p, v);
  db.prepare(
    "INSERT INTO releases VALUES(?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data",
  ).run(p.id, JSON.stringify(release));
  rebuildPublic(db);
  const ids = new Set(
    db
      .prepare("SELECT id FROM public.articles")
      .all()
      .map((r) => String(r.id)),
  );
  return {
    id: p.id,
    path: "/" + (p.kind === "article" ? "n" : "t") + "/" + p.id,
    articles: release.articles.map((a) => ({
      id: a.id,
      ...publicMarkdown(a.body, ids, new Set(a.assets)),
      assets: a.assets,
    })),
  };
}
export function withdraw(db: DatabaseSync, id: string) {
  if (!db.prepare("DELETE FROM releases WHERE id=?").run(id).changes)
    missing("找不到发布记录");
  rebuildPublic(db);
  return { id };
}
