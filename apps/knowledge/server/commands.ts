import { references } from "./links.ts";
import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { isDeepStrictEqual as equal } from "node:util";
import { z } from "zod";
import {
  action,
  batchActions,
  conflict,
  envelope,
  id,
  selection,
  missing,
  type Note,
  type Suggestion,
} from "../shared/model.ts";
import {
  allChanges,
  allNotes,
  head,
  putChange,
  saveNote,
  transaction,
} from "./storage.ts";
import { reduce, checkBranches, targets } from "./domain.ts";
import { decide, edit, submit } from "./review.ts";
import { publication, publish, withdraw } from "./publication.ts";

const proposedAction = z.union([action, action.options[0].omit({ id: true })]);
const proposalFile = z.array(proposedAction).max(1000);
function allocate(actions: z.infer<typeof proposalFile>) {
  return actions.map((a) => ("id" in a ? a : { ...a, id: randomUUID() }));
}
export const operation = z.discriminatedUnion("op", [
  z.strictObject({ op: z.literal("apply"), actions: batchActions }),
  z.strictObject({
    op: z.literal("submit"),
    batch: id,
    actions: proposalFile.min(1),
  }),
  z.strictObject({
    op: z.literal("revise"),
    batch: id,
    edits: z.array(z.strictObject({ id, action })).default([]),
    withdraw: z.array(id).default([]),
    actions: proposalFile.default([]),
  }),
  z.strictObject({ op: z.literal("edit"), id, action }),
  z.strictObject({
    op: z.literal("decide"),
    decision: z.enum(["accept", "reject", "reopen"]),
    ids: selection,
  }),
  z.strictObject({ op: z.literal("undo"), id }),
  z.strictObject({ op: z.literal("publish"), publication }),
  z.strictObject({ op: z.literal("withdraw"), id }),
]);
interface Journal {
  notes: { id: string; before: Note | null; after: Note | null }[];
  changes: {
    id: string;
    before: Suggestion | null;
    after: Suggestion | null;
  }[];
}
function deltas<T>(before: Map<string, T>, after: Map<string, T>) {
  return [...new Set([...before.keys(), ...after.keys()])]
    .filter((id) => !equal(before.get(id), after.get(id)))
    .map((id) => ({
      id,
      before: before.get(id) ?? null,
      after: after.get(id) ?? null,
    }));
}
export function command(db: DatabaseSync, input: unknown, preview = false) {
  const e = envelope.parse(input),
    op = operation.parse(e.payload);
  return transaction(
    db,
    () => {
      const current = head(db);
      if (current.epoch !== e.epoch) conflict("工作区身份已改变");
      const old = db
        .prepare("SELECT input,result FROM commands WHERE id=?")
        .get(e.commandId);
      if (old) {
        if (!equal(JSON.parse(String(old.input)), e))
          conflict("命令 ID 已用于其他请求");
        return JSON.parse(String(old.result));
      }
      if (current.revision !== e.baseRevision)
        conflict("工作区已更新，请重新读取后提交", current);
      const v = current.revision + 1,
        time = new Date().toISOString();
      const before = allNotes(db),
        notes = new Map(before);
      const changes = () => new Map(allChanges(db).map((s) => [s.id, s]));
      const prior = changes();
      let result: unknown, undoId: string | undefined;
      switch (op.op) {
        case "apply":
          for (const a of op.actions) reduce(db, notes, a, v, time);
          break;
        case "submit":
          result = submit(db, notes, allocate(op.actions), op.batch, v, time);
          break;
        case "revise": {
          for (const id of [...op.edits.map((e) => e.id), ...op.withdraw])
            if (prior.get(id)?.batch !== op.batch) conflict("建议不在指定批次");
          for (const item of op.edits)
            edit(db, notes, item.id, item.action, v, time);
          const withdrawn = op.withdraw.length
            ? decide(db, notes, op.withdraw, "reject", v, time)
            : [];
          const added = op.actions.length
            ? submit(db, notes, allocate(op.actions), op.batch, v, time)
            : [];
          result = { withdrawn, added };
          break;
        }
        case "edit":
          edit(db, notes, op.id, op.action, v, time);
          break;
        case "decide":
          result = decide(db, notes, op.ids, op.decision, v, time);
          break;
        case "publish":
          result = publish(db, notes, op.publication, v);
          break;
        case "withdraw":
          result = withdraw(db, op.id);
          break;
        case "undo": {
          const row = db
            .prepare("SELECT data FROM history WHERE id=?")
            .get(op.id);
          if (!row) missing("找不到可撤销操作");
          const journal: Journal = JSON.parse(String(row.data));
          for (const d of journal.notes) {
            if (!equal(notes.get(d.id) ?? null, d.after))
              conflict("后续修改阻止撤销");
            if (d.before)
              notes.set(d.id, { ...d.before, version: v, updatedAt: time });
            else notes.delete(d.id);
          }
          for (const d of journal.changes) {
            if (!equal(prior.get(d.id) ?? null, d.after))
              conflict("建议已在其他设备修改");
            if (d.before) putChange(db, d.before);
            else db.prepare("DELETE FROM changes WHERE id=?").run(d.id);
          }
          // Removing a creator must preserve later branches, relations and pending dependencies.
          const removed = new Set(
            journal.notes.filter((d) => !d.before).map((d) => d.id),
          );
          for (const d of journal.notes)
            if (d.before) checkBranches(notes, notes.get(d.id)!);
          for (const n of notes.values())
            if (
              removed.size &&
              (n.branches.some((b) => b.parent && removed.has(b.parent)) ||
                n.attributes.some(
                  (a) => a.type === "relation" && removed.has(a.target),
                ) ||
                references(n.body).notes.some((id) => removed.has(id)))
            )
              conflict("后续笔记仍引用该内容");
          const remaining = changes();
          const pending = [...remaining.values()].filter(
            (s) => s.status === "pending",
          );
          const creators = new Set(
            pending
              .filter((s) => s.action.kind === "create")
              .map((s) => s.action.id),
          );
          for (const s of pending)
            if (
              s.deps.some((id) => !remaining.has(id)) ||
              targets(s.action).some(
                (id) => removed.has(id) && !creators.has(id),
              )
            )
              conflict("其他待审内容仍依赖此建议");
          break;
        }
      }
      const journal = {
        notes: deltas(before, notes),
        changes: deltas(prior, changes()),
      };
      for (const d of journal.notes) saveNote(db, d.id, d.after, v);
      if (journal.notes.length || journal.changes.length) {
        undoId = randomUUID();
        db.prepare("INSERT INTO history VALUES(?,?,?)").run(
          undoId,
          v,
          JSON.stringify(journal),
        );
      }
      const response = {
        revision: v,
        ...(result === undefined ? {} : { result }),
        ...(undoId ? { undoId } : {}),
        notes: journal.notes.map((d) => d.after ?? { id: d.id, removed: true }),
        changes: journal.changes.map((d) => d.after),
      };
      db.prepare("UPDATE knowledge_meta SET revision=?").run(v);
      db.prepare("INSERT INTO commands VALUES(?,?,?)").run(
        e.commandId,
        JSON.stringify(e),
        JSON.stringify(response),
      );
      return response;
    },
    preview,
  );
}
