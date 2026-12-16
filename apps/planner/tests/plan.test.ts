import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import { planEntries } from "../shared/plan.ts";
import { loadChangeIntent } from "../server/change-intents.ts";
import { getChangeSet, overlayRevision } from "../server/change-overlay.ts";
import { getItem, head, items, migrate, openDatabase } from "../server/db.ts";
import { digest, exportJson, importJson } from "../server/export.ts";
import { bootstrap } from "../server/queries.ts";
import { scenario } from "./helpers.ts";

test("A11 — pin, deadline, follow-up and plan priorities use one row per active ID", () => {
  const { db, create, send } = scenario();
  const today = "2026-12-25";
  const pin = create("Pin", { attention: "pinned", plannedDate: "2027-02-01" });
  const due = create("Due", { dueDate: today, plannedDate: "2026-12-20" });
  const late = create("Late", { dueDate: "2026-12-24" });
  const missed = create("Missed", {
    plannedDate: "2026-11-12",
    dueDate: "2026-12-26",
  });
  const plan = create("Today", { plannedDate: today });
  const first = create("Same title", {
    plannedDate: "2026-12-26",
    dueDate: "2026-12-28",
  });
  const second = create("Same title", {
    plannedDate: "2026-12-26",
    dueDate: "2026-12-26",
  });
  const boundary = create("Boundary", { dueDate: "2027-01-01" });
  const far = create("Later", { attention: "none", plannedDate: "2027-01-02" });
  const follow = create("Waiting", { plannedDate: "2026-12-01" });
  send({ kind: "wait", id: follow });
  send({
    kind: "update",
    id: follow,
    fields: { followupDate: today },
    base: { followupDate: null },
  });
  const waiting = create("Paused plan", { plannedDate: today });
  send({ kind: "wait", id: waiting });
  send({ kind: "wait", id: boundary });
  for (const kind of ["trash", "complete", "cancel"] as const)
    send({ kind, id: create(kind, { attention: "pinned", dueDate: today }) });
  const candidates = bootstrap(db, "development", "test", "plan").items;
  const ids = (day: string) =>
    planEntries(candidates, day).map(({ item }) => item.id);
  assert.deepEqual(ids(today), [
    pin,
    late,
    due,
    follow,
    missed,
    plan,
    second,
    first,
    boundary,
  ]);
  assert.equal(ids("2026-12-26").at(-1), far);
  assert.ok(!ids("2026-12-24").includes(follow));
  send({ kind: "move", id: pin, attention: "none" });
  assert.ok(!planEntries(items(db), today).some(({ item }) => item.id === pin));
  db.close();
});

test("D03 — pre-plan SQLite and JSON upgrades retain tree, text, review edits and undo", () => {
  const { db, create, send, client } = scenario();
  const root = create("now", {
    attention: "pinned",
    notes: '{"attention":"later"}',
  });
  const child = create("next", { parentId: root, plannedDate: "2027-01-02" });
  const hidden = create("later", { attention: "none" });
  const removed = send({ kind: "trash", id: root, branch: true });
  const batch = loadChangeIntent(db, {
    id: randomUUID(),
    name: "plan.json",
    context: head(db),
    intent: { actions: [{ kind: "move", item: "later", attention: "pinned" }] },
  });
  const state = JSON.parse(exportJson(db));
  state.schemaVersion = 8;
  const data = state.data;
  const group = data.changeSets[0].file.groups[0];
  group.actions[0].attention = "next";
  data.changeSets[0].draft.edits.push({
    groupId: group.id,
    action: 0,
    key: "attention",
    value: "now",
  });
  for (const item of data.items) item.attention = item.title;
  for (const op of data.operations) {
    for (const field of ["changes", "result"]) {
      op[field] = JSON.stringify(JSON.parse(op[field]), (_key, v) =>
        v?.attention && v.title ? { ...v, attention: v.title } : v,
      );
    }
  }
  state.checksum = digest(JSON.stringify(data));
  const legacy = openDatabase(":memory:");
  const dir = new URL("../server/migrations/", import.meta.url);
  for (const file of readdirSync(dir)
    .filter((f) => f.startsWith("00") && f < "009")
    .sort())
    legacy.exec(readFileSync(new URL(file, dir), "utf8"));
  legacy.exec("PRAGMA user_version=8");
  legacy
    .prepare("INSERT INTO meta(id,epoch,revision) VALUES(1,?,?)")
    .run(head(db).epoch, data.revision);
  legacy
    .prepare("INSERT INTO workspace_settings(id,value) VALUES(1,?)")
    .run(JSON.stringify(data.settings));
  legacy.exec("BEGIN");
  for (const item of data.items)
    legacy
      .prepare("INSERT INTO items(id,body) VALUES(?,?)")
      .run(item.id, JSON.stringify(item));
  legacy.exec("COMMIT");
  for (const op of data.operations)
    legacy
      .prepare(
        "INSERT INTO operations VALUES(:id,:client_id,:kind,:request_hash,:revision,:created_at,:result,:changes,:undoable)",
      )
      .run(op);
  legacy
    .prepare("INSERT INTO change_sets(id,data) VALUES(?,?)")
    .run(batch.file.id, JSON.stringify(data.changeSets[0]));
  const draftRevision = overlayRevision(legacy);
  migrate(legacy);
  assert.equal(overlayRevision(legacy), draftRevision);
  const restored = openDatabase(":memory:");
  importJson(restored, JSON.stringify(state));
  for (const upgraded of [legacy, restored]) {
    assert.equal(head(upgraded).revision, head(db).revision);
    assert.deepEqual(getItem(upgraded, root), getItem(db, root));
    assert.deepEqual(getItem(upgraded, child), getItem(db, child));
    assert.deepEqual(getItem(upgraded, hidden), getItem(db, hidden));
    const review = getChangeSet(upgraded, batch.file.id);
    assert.equal(review.draft.edits[0].value, "pinned");
    assert.deepEqual(review.file.groups[0].actions[0], {
      kind: "move",
      id: hidden,
      attention: "none",
    });
    scenario(upgraded).send(
      { kind: "undo", targetId: removed.undoId! },
      { clientId: client },
    );
    assert.equal(getItem(upgraded, root)?.deletedAt, null);
    assert.equal(getItem(upgraded, child)?.parentId, root);
    upgraded.close();
  }
  db.close();
});
