import test from "node:test";
import assert from "node:assert/strict";
import { select, initial, split, close, plan, note } from "../web/layout.ts";
test("Tabs identify views and never mount the same document in two panes", () => {
  const tree = plan({ view: "tree", focus: "a" }),
    doc = note("b");
  const screen = split(select(select(initial, tree), doc));
  assert.equal(screen.other, tree);
  const focused = select(screen, tree);
  assert.equal(focused.other, doc);
  assert.equal(focused.tabs.length, 3);
  assert.equal(close(focused, tree).current, doc);
  assert.deepEqual(close(initial, "home"), initial);
});
