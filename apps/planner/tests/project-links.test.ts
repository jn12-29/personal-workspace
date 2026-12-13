import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { scenario } from "./helpers.ts";
import { settings } from "../server/db.ts";
test("Project links retain distinct Knowledge parents, survive theme changes and support undo", () => {
  const { create, send, db } = scenario();
  const project = create("Research");
  const target = { project, note: randomUUID(), parent: null };
  const clone = { ...target, parent: randomUUID() };
  for (const t of [target, clone])
    send({ kind: "settings", link: { target: t, connected: true } });
  send({ kind: "settings", theme: "dark" });
  assert.deepEqual(settings(db).projectLinks, [target, clone]);
  const change = send({ kind: "settings", link: { target, connected: false } });
  assert.deepEqual(settings(db).projectLinks, [clone]);
  send({ kind: "undo", targetId: change.undoId! });
  assert.deepEqual(settings(db).projectLinks, [target, clone]);
  db.close();
});
