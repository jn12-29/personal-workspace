import assert from "node:assert/strict";
import { cp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";
import {
  backupDatabase,
  backupStatus,
  createBackups,
  retainedPoints,
} from "../server/backup.ts";
import { openDatabase } from "../server/db.ts";
import { scenario, temporary } from "./helpers.ts";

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

test("Unchanged checks reuse bytes, clean duplicate directories and publish a fresh status", async (t) => {
  const storage = await temporary();
  t.after(storage.dispose);
  await mkdir(storage.dataDir);
  const db = openDatabase(join(storage.dataDir, "workspace.sqlite"));
  t.after(() => db.close());
  const { create } = scenario(db);
  create("Original");
  const initial = await backupDatabase(storage);
  const duplicate = join(
    storage.backupDir,
    "workspace-2026-01-01T00-00-00.000Z-aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
  );
  await cp(initial.path, duplicate, { recursive: true });
  const again = await backupDatabase(storage, "scheduled");
  assert.equal(initial.path, again.path);
  assert.ok(again.lastSuccess! > initial.lastSuccess!);
  assert.equal((await backupStatus(storage)).lastSuccess, again.lastSuccess);
  const archives = async () =>
    (await readdir(storage.backupDir)).filter((n) =>
      n.startsWith("workspace-"),
    );
  assert.equal((await archives()).length, 1);
  create("New");
  const changed = await backupDatabase(storage);
  assert.notEqual(changed.path, initial.path);
  assert.equal((await archives()).length, 1);
  const catalog = JSON.parse(
    await readFile(join(storage.backupDir, ".retention.json"), "utf8"),
  );
  assert.equal(catalog.points.length, 1);
  await writeFile(join(changed.path, "workspace.sqlite"), "corrupt");
  await assert.rejects(backupDatabase(storage), /checksum/);
  await rm(changed.path, { recursive: true });
  await assert.rejects(backupDatabase(storage), /Missing retained/);
});

test("The daily backup interval starts at the latest manual or scheduled success", async (t) => {
  const storage = await temporary();
  t.after(storage.dispose);
  await mkdir(storage.dataDir);
  const db = openDatabase(join(storage.dataDir, "workspace.sqlite"));
  t.after(() => db.close());
  scenario(db).create("Daily");
  const now = Date.parse("2026-12-01T09:00:00Z");
  const hour = 3_600_000;
  t.mock.timers.enable({ apis: ["Date"], now });
  const backups = createBackups(storage);
  const first = backups.manual();
  assert.equal(backups.manual(), first);
  await first;
  for (const hours of [23, 24]) {
    t.mock.timers.setTime(now + hours * hour);
    await backups.start();
    await backups.stop();
    assert.equal(
      (await backups.status()).lastSuccess,
      new Date(now + (hours === 24 ? 24 : 0) * hour).toISOString(),
    );
  }
});
