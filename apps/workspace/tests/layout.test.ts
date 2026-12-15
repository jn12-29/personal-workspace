import test from "node:test";
import fc from "fast-check";
import assert from "node:assert/strict";
import { select, initial, split, close, plan, note } from "../web/layout.ts";
test("Tabs identify views and never mount the same document in two panes", () => {
  const tree = plan({ view: "tree", focus: "a" }),
    doc = note("b");
  const screen = split(select(select(initial, tree), doc));
  assert.equal(screen.other, tree);
  const focused = select(screen, tree);
  assert.equal(focused.other, doc);
  assert.equal(close(focused, tree).current, doc);
  assert.deepEqual(close(initial, "home"), initial);
});

test("Tab selection, closing and splitting never show a closed or duplicated view", () => {
  const view = fc.constantFrom(
    "home",
    "settings",
    note("a"),
    note("b"),
    plan({ view: "tree" }),
  );
  const step = fc.oneof(
    view.map((key) => ({ action: "select" as const, key })),
    fc.constant({ action: "split" as const }),
    fc.nat().map((index) => ({ action: "close" as const, index })),
  );
  fc.assert(
    fc.property(fc.array(step, { minLength: 1, maxLength: 80 }), (steps) => {
      let state = initial;
      for (const op of steps) {
        if (op.action === "split") state = split(state);
        else if (op.action === "select") state = select(state, op.key);
        else state = close(state, state.tabs[op.index % state.tabs.length]);
        assert.equal(new Set(state.tabs).size, state.tabs.length);
        assert.ok(state.tabs.includes(state.current));
        if (state.other) {
          assert.ok(state.tabs.includes(state.other));
          assert.notEqual(state.current, state.other);
        }
      }
    }),
  );
});
