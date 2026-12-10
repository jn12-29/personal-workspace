import type { DatabaseSync } from "node:sqlite";
import {
  conflict,
  missing,
  type Action,
  type Note,
  type Notes,
} from "../shared/model.ts";
import { version } from "./storage.ts";
import { references } from "./links.ts";

export function live(notes: Notes, id: string): Note {
  const n = notes.get(id);
  if (!n || n.deleted) missing("笔记不存在或已移入回收站");
  return n;
}
export function targets(a: Action): string[] {
  const ids = [a.id];
  if ("parent" in a && a.parent) ids.push(a.parent);
  if (a.kind === "attributes")
    ids.push(
      ...a.value.flatMap((v) => (v.type === "relation" ? [v.target] : [])),
    );
  const md =
    a.kind === "create"
      ? a.body
      : a.kind === "body"
        ? a.value
        : a.kind === "patch"
          ? a.replace
          : "";
  return ids.concat(md.includes("/n/") ? references(md).notes : []);
}
export function checkBranches(notes: Notes, n: Note) {
  const seen = new Set<string>();
  function visit(id: string) {
    if (id === n.id) conflict("归属会形成循环");
    if (seen.has(id)) return;
    seen.add(id);
    for (const b of notes.get(id)?.branches ?? [])
      if (b.parent) visit(b.parent);
  }
  for (const b of n.branches) if (b.parent) visit(b.parent);
}
export function field(a: Action): keyof Note | "*" {
  if (a.kind.startsWith("branch.")) return "branches";
  if (a.kind.startsWith("attachment.")) return "attachments";
  if (a.kind === "patch") return "body";
  if (a.kind === "trash" || a.kind === "restore") return "deleted";
  if (["title", "body", "inbox", "attributes"].includes(a.kind))
    return a.kind as keyof Note;
  return "*";
}
export function reduce(
  db: DatabaseSync,
  notes: Notes,
  a: Action,
  v: number,
  time: string,
): Note {
  const previous = notes.get(a.id);
  function order(parent: string | null) {
    let max = 0;
    for (const n of notes.values())
      for (const b of n.branches)
        if (b.parent === parent) max = Math.max(max, b.order);
    return max + 1024;
  }
  let n: Note;
  if (a.kind === "create") {
    if (previous) conflict("笔记 ID 已存在");
    if (a.parent) live(notes, a.parent);
    n = {
      id: a.id,
      title: a.title,
      body: a.body,
      inbox: a.inbox,
      createdAt: time,
      updatedAt: time,
      deleted: false,
      version: v,
      branches: [{ parent: a.parent, order: order(a.parent) }],
      attributes: [],
      attachments: [],
    };
  } else {
    if (!previous) missing("找不到目标笔记");
    if (previous.deleted && a.kind !== "restore" && a.kind !== "revision")
      conflict("请先恢复笔记");
    n = structuredClone(previous);
    switch (a.kind) {
      case "title":
        n.title = a.value;
        break;
      case "body":
        n.body = a.value;
        break;
      case "inbox":
        n.inbox = a.value;
        break;
      case "patch": {
        const pos = n.body.indexOf(a.find);
        if (pos < 0 || n.body.indexOf(a.find, pos + 1) >= 0)
          conflict("局部替换需要唯一匹配的原文");
        n.body =
          n.body.slice(0, pos) + a.replace + n.body.slice(pos + a.find.length);
        break;
      }
      case "attributes":
        for (const attr of a.value)
          if (attr.type === "relation") live(notes, attr.target);
        n.attributes = a.value;
        break;
      case "branch.remove":
        n.branches = n.branches.filter((b) => b.parent !== a.parent);
        if (n.branches.length === previous.branches.length)
          missing("找不到指定归属");
        if (!n.branches.length)
          conflict("最后一个归属可移动到根目录，或将笔记移入回收站");
        break;
      case "branch.move":
      case "branch.add": {
        if (a.parent) live(notes, a.parent);
        if (a.kind === "branch.move") {
          if (!n.branches.some((b) => b.parent === a.from))
            conflict("原归属已改变");
          n.branches = n.branches.filter((b) => b.parent !== a.from);
        }
        if (n.branches.some((b) => b.parent === a.parent))
          conflict("该归属已存在");
        n.branches.push({
          parent: a.parent,
          order: a.order ?? order(a.parent),
        });
        break;
      }
      case "attachment.add":
        if (!db.prepare("SELECT 1 FROM blobs WHERE id=?").get(a.asset))
          missing("附件尚未上传");
        if (!n.attachments.includes(a.asset)) n.attachments.push(a.asset);
        break;
      case "attachment.remove":
        n.attachments = n.attachments.filter((i) => i !== a.asset);
        break;
      case "trash":
        n.deleted = true;
        break;
      case "restore":
        n.deleted = false;
        break;
      case "revision":
        n = version(db, a.id, a.version);
        break;
    }
  }
  if (n.branches !== previous?.branches) checkBranches(notes, n);
  n.version = v;
  n.updatedAt = time;
  notes.set(a.id, n);
  return n;
}
export function visibleBranches(n: Note, notes: Notes) {
  const bs = n.branches.filter(
    (b) => !b.parent || (!notes.get(b.parent)?.deleted && notes.has(b.parent)),
  );
  return bs.length ? bs : [{ parent: null, order: 0 }];
}
export function paths(notes: Notes, id: string): string[] {
  const cache = new Map<string, string[]>();
  function walk(key: string): string[] {
    const cached = cache.get(key);
    if (cached) return cached;
    const n = notes.get(key);
    if (!n) return [];
    const result = visibleBranches(n, notes).flatMap((b) =>
      (b.parent ? walk(b.parent) : [""]).map((p) => p + "/" + n.title),
    );
    cache.set(key, result);
    return result;
  }
  return walk(id);
}
