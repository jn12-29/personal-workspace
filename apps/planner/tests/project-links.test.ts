import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { scenario } from "./helpers.ts";
import { settings } from "../server/db.ts";
test("Planner alone cannot create unchecked links", (t) => {
  const { db, create, send } = scenario();
  t.after(() => db.close());
  const target = {
    project: create("Research"),
    note: randomUUID(),
    parent: null,
  };
  assert.throws(
    () => send({ kind: "settings", link: { target, connected: true } }),
    /笔记/,
  );
  assert.deepEqual(settings(db).projectLinks, []);
});
