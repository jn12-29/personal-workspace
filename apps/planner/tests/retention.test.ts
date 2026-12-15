import assert from "node:assert/strict";
import test from "node:test";
import fc from "fast-check";
import { retainedPoints } from "../server/backup.ts";

const points = (...times: string[]) =>
  times.map((at, i) => ({
    at,
    name: String(i),
    hash: String(i),
  }));

test("Shanghai midnight, Monday and month boundary select the newest point in each slot", () => {
  const now = "2026-02-01T16:00:00Z"; // Monday, February 2
  const records = points(
    now,
    "2026-02-01T15:59:59Z",
    "2026-02-01T03:00:00Z",
    "2026-01-31T15:59:59Z",
    "2026-01-25T15:59:59Z",
    "2025-12-31T15:59:59Z",
  );
  assert.deepEqual(
    retainedPoints(records, now, { daily: 2, weekly: 2, monthly: 2 }).map(
      (p) => p.name,
    ),
    ["0", "1", "3"],
  );
  assert.deepEqual(
    retainedPoints(records, now, { daily: 1, weekly: 3, monthly: 1 }).map(
      (p) => p.name,
    ),
    ["0", "1", "4"],
  );
});

test("Default windows expire by calendar age even with sparse history and always keep the latest", () => {
  const now = "2026-12-14T03:00:00Z";
  const records = points(
    now,
    "2026-12-13T01:00:00Z",
    "2026-12-07T16:00:00Z", // First retained day in Shanghai
    "2026-12-07T15:59:59Z",
    "2026-11-30T01:00:00Z",
    "2026-11-22T16:00:00Z", // Start of the fourth week
    "2026-11-22T15:59:59Z",
    "2026-01-01T00:00:00Z",
    "2025-12-01T00:00:00Z",
  );
  assert.deepEqual(
    retainedPoints(records, now).map((p) => p.name),
    ["0", "1", "2", "4", "5", "7"],
  );
  assert.deepEqual(retainedPoints(records.slice(-1), now), records.slice(-1));
});

test("Pruning after each backup preserves the same restore points as pruning the complete history", () => {
  const ages = fc.uniqueArray(
    fc.oneof(
      fc.integer({ min: 0, max: 48 * 60 }),
      fc.integer({ min: 0, max: 400 * 24 * 60 }),
    ),
    { minLength: 3, maxLength: 40 },
  );
  fc.assert(
    fc.property(ages, (minutes) => {
      const now = Date.parse("2028-03-01T00:00:00+08:00");
      const history = points(
        ...minutes.map((age) => new Date(now - age * 60000).toISOString()),
      );
      const ordered = history.toSorted((a, b) => a.at.localeCompare(b.at));
      let kept: typeof history = [];
      for (const point of ordered)
        kept = retainedPoints([...kept, point], point.at);
      assert.deepEqual(kept, retainedPoints(history, ordered.at(-1)!.at));
    }),
  );
});
