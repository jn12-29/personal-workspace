import type { DatabaseSync } from "node:sqlite";
import { conflict, missing, type Note, type Notes } from "../shared/model.ts";
import { paths, visibleBranches } from "./domain.ts";
import { references } from "./links.ts";
import { allNotes, allChanges, head, searchText } from "./storage.ts";
import { overlay } from "./review.ts";
import { releases } from "./publication.ts";
export function summary(n: Note, notes: Notes) {
  return {
    id: n.id,
    title: n.title,
    deleted: n.deleted,
    inbox: n.inbox,
    updatedAt: n.updatedAt,
    version: n.version,
    branches: visibleBranches(n, notes),
  };
}
export function workspace(db: DatabaseSync, pending = false) {
  const formal = allNotes(db);
  const notes = pending ? overlay(db, formal).notes : formal;
  return {
    ...head(db),
    notes: [...notes.values()].map((n) => summary(n, notes)),
    pending: allChanges(db).filter((s) => s.status === "pending").length,
    publications: releases(db).map(
      ({ id, kind, title, members, at, articles }) => ({
        id,
        kind,
        title,
        members,
        at,
        versions: Object.fromEntries(articles.map((a) => [a.id, a.version])),
      }),
    ),
  };
}
export function context(db: DatabaseSync, key: string, pending: boolean) {
  const formal = allNotes(db),
    { notes, conflicts } = pending
      ? overlay(db, formal)
      : { notes: formal, conflicts: {} };
  const found = notes.has(key)
    ? [notes.get(key)!]
    : [...notes.values()].filter(
        (n) =>
          !n.deleted &&
          (key.startsWith("/")
            ? paths(notes, n.id).includes(key)
            : n.title === key),
      );
  if (found.length > 1)
    conflict("找到多个同名笔记，请使用 ID", {
      candidates: found.map((n) => ({
        ...summary(n, notes),
        paths: paths(notes, n.id),
      })),
    });
  const n = found[0];
  if (!n) missing("找不到笔记");
  const active = [...notes.values()].filter((x) => !x.deleted);
  const related = active.filter((x) =>
    x.attributes.some((a) => a.type === "relation" && a.target === n.id),
  );
  const backlinks = active.filter(
    (x) => x.body.includes(n.id) && references(x.body).notes.includes(n.id),
  );
  const names = (list: Note[]) =>
    list.map((x) => ({ id: x.id, title: x.title }));
  const revs = db
    .prepare(
      "SELECT version FROM revisions WHERE id=? AND data IS NOT NULL ORDER BY version DESC",
    )
    .all(n.id)
    .map((r) => Number(r.version));
  const assets = n.attachments.map((id) =>
    db
      .prepare(
        "SELECT id,name,type,length(bytes) AS size FROM blobs WHERE id=?",
      )
      .get(id),
  );
  return {
    ...head(db),
    note: n,
    paths: paths(notes, n.id),
    children: names(
      active.filter((x) => x.branches.some((b) => b.parent === n.id)),
    ),
    targets: references(n.body).notes,
    backlinks: names(backlinks),
    related: names(related),
    assets,
    revisions: revs,
    conflicts,
  };
}
export function search(db: DatabaseSync, q: string, pending: boolean) {
  const formal = allNotes(db),
    notes = pending ? overlay(db, formal).notes : formal;
  const text = q.trim().normalize("NFKC").toLowerCase();
  if (!text) return [];
  const long = [...text].length >= 3;
  const ids = pending
    ? null
    : new Set(
        db
          .prepare(
            long
              ? "SELECT id FROM search WHERE search MATCH ?"
              : "SELECT id FROM search WHERE instr(content,?)>0",
          )
          .all(long ? '"' + text.replaceAll('"', '""') + '"' : text)
          .map((r) => String(r.id)),
      );
  return [...notes.values()]
    .filter((n) => !n.deleted)
    .flatMap((n) => {
      const locations = paths(notes, n.id);
      const hit = ids ? ids.has(n.id) : searchText(n).includes(text);
      return hit ||
        locations.some((p) => p.normalize("NFKC").toLowerCase().includes(text))
        ? [{ ...summary(n, notes), paths: locations }]
        : [];
    });
}
export function overview(db: DatabaseSync) {
  const w = workspace(db),
    active = w.notes.filter((n) => !n.deleted);
  function list(ns: typeof active) {
    return (
      ns
        .slice(0, 20)
        .map((n) => "- " + n.title + " (" + n.id + ")")
        .join("\n") || "（无）"
    );
  }
  return [
    "# 知识库概览",
    "修订 " +
      w.revision +
      " · " +
      active.length +
      " 篇笔记 · " +
      w.pending +
      " 项待审 · " +
      w.publications.length +
      " 个发布",
    "## 根目录",
    list(active.filter((n) => n.branches.some((b) => !b.parent))),
    "## 近期修改",
    list(active.toSorted((a, b) => b.updatedAt.localeCompare(a.updatedAt))),
    "## 待整理",
    list(active.filter((n) => n.inbox)),
    "## 下一步",
    "workspace knowledge tree · workspace knowledge search 关键词 · workspace knowledge context ID · workspace knowledge changes show",
  ].join("\n\n");
}
