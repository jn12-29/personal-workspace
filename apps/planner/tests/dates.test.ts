import assert from "node:assert/strict";
import test from "node:test";
import fc from "fast-check";
import {
  addDays,
  addMonths,
  localDay,
  nextOccurrence,
} from "../shared/dates.ts";
import type { Recurrence } from "../shared/model.ts";

const monthly: Recurrence = { period: "month", interval: 1, endDate: null };

test("A11 — the same instant can fall on different workspace days", () => {
  assert.equal(
    localDay(new Date("2026-12-01T01:00Z"), "America/Los_Angeles"),
    "2026-11-30",
  );
  assert.equal(
    localDay(new Date("2026-12-01T01:00Z"), "Asia/Shanghai"),
    "2026-12-01",
  );
});

test("A12 — end-of-month recurrences return to the original anchor after a short month", () => {
  assert.equal(addMonths("2024-01-31", 1), "2024-02-29");
  assert.equal(
    nextOccurrence("2024-01-31", "2024-02-29", "2024-03-15", monthly),
    "2024-03-31",
  );
  assert.equal(
    nextOccurrence("2024-02-29", "2025-02-28", "2028-01-01", {
      ...monthly,
      period: "year",
    }),
    "2028-02-29",
  );
});

test("A12 — daily and weekly rules skip missed dates and respect inclusive end dates", () => {
  fc.assert(
    fc.property(
      fc.constantFrom("day" as const, "week" as const),
      fc.integer({ min: 1, max: 999 }),
      fc.integer({ min: 0, max: 50 }),
      fc.integer({ min: 0, max: 90 }),
      (period, interval, count, overdue) => {
        const anchor = "2024-02-29";
        const step = period === "week" ? 7 * interval : interval;
        const current = addDays(anchor, count * step);
        const today = addDays(current, overdue);
        let due = addDays(current, step);
        while (due < today) due = addDays(due, step);
        const next = (endDate: string) =>
          nextOccurrence(anchor, current, today, { period, interval, endDate });
        assert.equal(next(due), due);
        assert.equal(next(addDays(due, -1)), null);
      },
    ),
  );
});
