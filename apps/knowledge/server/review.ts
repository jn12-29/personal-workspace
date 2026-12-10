import { dependencyOrder } from "../../../packages/runtime/review.ts";
import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { isDeepStrictEqual as equal } from "node:util";
import {
  conflict,
  missing,
  type Action,
  type Note,
  type Notes,
  type Suggestion,
} from "../shared/model.ts";
import { field, reduce, targets } from "./domain.ts";
import { allChanges, putChange } from "./storage.ts";

function baseline(s: Suggestion, n: Note | null) {
  const key = field(s.action);
  if (key === "*") {
    if (!n || !s.before) return n === s.before;
    const content = (note: Note) => ({
      title: note.title,
      body: note.body,
      inbox: note.inbox,
      deleted: note.deleted,
      branches: note.branches,
      attributes: note.attributes,
      attachments: note.attachments,
    });
    return equal(content(n), content(s.before));
  }
  if (!n || !s.before) return false;
  if (s.action.kind === "patch") return n.body.includes(s.action.find);
  return equal(n[key], s.before[key]) && n.deleted === s.before.deleted;
}
export function simulate(
  db: DatabaseSync,
  notes: Notes,
  s: Suggestion,
  v: number,
  time: string,
) {
  const current = notes.get(s.action.id) ?? null;
  if (!baseline(s, current))
    conflict("候选内容的正式基线已变化，请编辑建议", { id: s.id });
  return reduce(db, notes, s.action, v, time);
}
function ordered(
  changes: Suggestion[],
  selected = changes.map((s) => s.id),
  reverse = false,
) {
  const ids = new Set(changes.map((s) => s.id));
  const groups = changes.map((s) => ({
    ...s,
    dependsOn: reverse ? ([] as string[]) : s.deps.filter((id) => ids.has(id)),
  }));
  if (reverse) {
    const map = new Map(groups.map((g) => [g.id, g]));
    for (const s of changes)
      for (const dep of s.deps) map.get(dep)?.dependsOn.push(s.id);
  }
  return dependencyOrder({ groups }, (_code, message) => conflict(message))(
    selected,
  );
}
export function overlay(
  db: DatabaseSync,
  formal: Notes,
  items = allChanges(db),
) {
  const notes = new Map(formal),
    conflicts: Record<string, string> = {},
    views = new Map<string, { before: Note | null; after: Note | null }>();
  for (const s of ordered(items.filter((s) => s.status === "pending"))) {
    const before = notes.get(s.action.id) ?? null;
    try {
      if (s.deps.some((id) => conflicts[id])) conflict("依赖项存在冲突");
      const after = simulate(
        db,
        notes,
        s,
        s.after!.version,
        s.after!.updatedAt,
      );
      views.set(s.id, { before, after });
    } catch (e) {
      conflicts[s.id] = (e as Error).message;
      views.set(s.id, { before, after: s.after });
    }
  }
  return { notes, conflicts, views };
}
function draft(
  db: DatabaseSync,
  notes: Notes,
  prior: Suggestion[],
  a: Action,
  batch: string,
  v: number,
  time: string,
  id: string,
) {
  const refs = new Set(targets(a)),
    key = field(a);
  const deps = prior
    .filter(
      (s) =>
        s.status === "pending" &&
        (((s.action.kind === "create" || s.action.kind === "restore") &&
          refs.has(s.action.id)) ||
          (s.action.id === a.id &&
            (key === "*" ||
              field(s.action) === "*" ||
              key === field(s.action)))),
    )
    .map((s) => s.id);
  const before = notes.get(a.id) ?? null;
  const after = reduce(db, notes, a, v, time);
  return {
    id,
    batch,
    action: a,
    before,
    after,
    deps,
    status: "pending",
  } satisfies Suggestion;
}
export function submit(
  db: DatabaseSync,
  formal: Notes,
  actions: Action[],
  batch: string,
  v: number,
  time: string,
) {
  const { notes } = overlay(db, formal),
    prior = allChanges(db),
    ids = [];
  for (const a of actions) {
    const s = draft(db, notes, prior, a, batch, v, time, randomUUID());
    prior.push(s);
    putChange(db, s);
    ids.push(s.id);
  }
  return ids;
}
export function edit(
  db: DatabaseSync,
  formal: Notes,
  id: string,
  a: Action,
  v: number,
  time: string,
) {
  const pending = allChanges(db).filter((s) => s.status === "pending");
  const s = pending.find((x) => x.id === id);
  if (!s) missing("找不到待审建议");
  if (
    s.action.id !== a.id ||
    (a.kind === "create") !== (s.action.kind === "create")
  )
    conflict("请保留候选的身份");
  const dependents = new Set(ordered(pending, [id], true).map((s) => s.id));
  const siblings = pending.filter((s) => !dependents.has(s.id));
  const { notes, conflicts } = overlay(db, formal, siblings);
  const updated = draft(
    db,
    notes,
    siblings.filter((s) => !conflicts[s.id]),
    a,
    s.batch,
    v,
    time,
    id,
  );
  const blockedCreators = pending.filter(
    (s) => s.id !== id && dependents.has(s.id) && s.action.kind === "create",
  );
  if (blockedCreators.some((s) => targets(a).includes(s.action.id)))
    conflict("变更依赖不能成环");
  putChange(db, updated);
}
export function decide(
  db: DatabaseSync,
  notes: Notes,
  ids: string[],
  decision: "accept" | "reject" | "reopen",
  v: number,
  time: string,
) {
  const changes = allChanges(db),
    selected = new Set(ids);
  for (const id of ids) {
    const s = changes.find((s) => s.id === id);
    if (!s || s.status !== (decision === "reopen" ? "rejected" : "pending"))
      conflict("建议状态已变化");
  }
  const candidates = changes.filter(
    (s) =>
      s.status !== "accepted" &&
      (decision !== "reject" || s.status === "pending"),
  );
  const order = ordered(candidates, ids, decision === "reject");
  for (const s of order) {
    if (decision === "accept" && s.status === "rejected")
      conflict("请先恢复被拒绝的依赖");
    if (decision === "reopen" && s.status !== "rejected") continue;
    selected.add(s.id);
    if (decision === "accept") simulate(db, notes, s, v, time);
    putChange(db, {
      ...s,
      status:
        decision === "accept"
          ? "accepted"
          : decision === "reject"
            ? "rejected"
            : "pending",
    });
  }
  return [...selected];
}
