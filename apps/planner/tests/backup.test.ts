import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { cp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import test, { type TestContext } from "node:test";
import {
  backupDatabase,
  backupStatus,
  createBackups,
  lockData,
  restoreDatabase,
} from "../server/backup.ts";
import { loadChangeIntent } from "../server/change-intents.ts";
import { overlay } from "../server/change-overlay.ts";
import { saveChangeDraft } from "../server/change-sets.ts";
import { getItem, head, items, openDatabase } from "../server/db.ts";
import { exportJson, exportMarkdown } from "../server/export.ts";
import { scenario, temporary } from "./helpers.ts";

async function fixture(t: TestContext) {
  const storage = await temporary();
  const live = join(storage.dataDir, "workspace.sqlite");
  await mkdir(storage.dataDir);
  const db = openDatabase(live);
  t.after(async () => {
    if (db.isOpen) db.close();
    await storage.dispose();
  });
  const archives = async () =>
    (await readdir(storage.backupDir)).filter((name) =>
      name.startsWith("workspace-"),
    );
  return { storage, live, archives, ...scenario(db) };
}

function reviewDraft(db: ReturnType<typeof openDatabase>) {
  for (const title of ["Proposal A", "Proposal B"])
    loadChangeIntent(db, {
      id: randomUUID(),
      name: "batch.json",
      intent: { actions: [{ kind: "create", title }] },
    });
  const pending = overlay(db);
  const selected = [pending.file.groups[0].id];
  const edits = [
    {
      groupId: pending.file.groups[1].id,
      action: 0,
      key: "title",
      value: "Reviewed B",
    },
  ];
  saveChangeDraft(db, {
    ...pending.draft,
    selected,
    edits,
  });

  return { selected, edits };
}

test("D01 — a WAL snapshot excludes uncommitted edits", async (t) => {
  const { storage, db, create, send } = await fixture(t);
  db.exec("PRAGMA journal_mode = WAL; PRAGMA wal_autocheckpoint=0;");
  const id = create("已提交", { plannedDate: "2026-12-01" });
  send({
    kind: "repeat",
    id,
    rule: { period: "week", interval: 1, endDate: null },
  });
  db.exec("BEGIN IMMEDIATE");
  db.prepare(
    "UPDATE items SET body = json_set(body, '$.notes', 'uncommitted') WHERE id = ?",
  ).run(id);
  const original = await backupDatabase(storage).finally(() =>
    db.exec("ROLLBACK"),
  );

  const snapshot = openDatabase(join(original.path, "workspace.sqlite"), true);
  t.after(() => snapshot.close());
  const item = getItem(snapshot, id)!;
  assert.equal(item.recurrence?.period, "week");
  assert.equal(item.notes, "");
});

test("D02 — a failed sync preserves the prior snapshot until a successful retry", async (t) => {
  const { storage, create, archives } = await fixture(t);
  create("Original");
  const original = await backupDatabase(storage);
  create("Changed");
  const syncDir = join(storage.directory, "sync");
  await writeFile(syncDir, "unusable");
  const failed = await backupDatabase({ ...storage, syncDir });
  assert.match(failed.lastError ?? "", /SYNC_COPY/);
  assert.equal(failed.copiedAt, null);
  assert.ok((await archives()).includes(basename(original.path)));
  await rm(syncDir);
  const copied = await backupDatabase({ ...storage, syncDir });
  assert.ok(copied.copiedAt);
  const synced = openDatabase(
    join(syncDir, basename(copied.path), "workspace.sqlite"),
    true,
  );
  t.after(() => synced.close());
  assert.equal(items(synced).length, 2);
});

test("D04 — restore requires exclusive access and invalidates stale commands without losing drafts", async (t) => {
  const { storage, db, live, create } = await fixture(t);
  const id = create("Original");
  const initialEpoch = head(db).epoch;
  const draft = reviewDraft(db);
  const original = await backupDatabase(storage);
  const release = await lockData(storage.dataDir);
  await assert.rejects(
    restoreDatabase(storage, original.path),
    /data directory is in use/,
  );
  await release();
  create("Changed");
  db.close();
  const restored = await restoreDatabase(storage, original.path);
  assert.ok(restored.previousPath);
  const current = openDatabase(live);
  t.after(() => current.close());
  assert.deepEqual(
    items(current).map((i) => i.title),
    ["Original"],
  );
  assert.equal(overlay(current).file.groups.length, 2);
  assert.deepEqual(overlay(current).draft.edits, draft.edits);
  assert.throws(
    () =>
      scenario(current).send({ kind: "complete", id }, { epoch: initialEpoch }),
    /工作区已恢复/,
  );
});

test("Markdown export includes captured item titles", (t) => {
  const { create, db } = scenario();
  t.after(() => db.close());
  create("已提交");
  assert.match(exportMarkdown(db), /^# Personal Planner[\s\S]*已提交/);
});

test("R02 — invalid exports leave the live database intact and valid JSON restores draft selections", async (t) => {
  const { storage, db, live, create } = await fixture(t);
  create("已提交");
  const draft = reviewDraft(db);
  const json = exportJson(db);
  create("Later");
  db.close();
  const file = join(storage.directory, "copy.json");
  await writeFile(file, json.replace("已提交", "tampered"));
  await assert.rejects(restoreDatabase(storage, file), /checksum/);
  const unchanged = openDatabase(live, true);
  assert.equal(items(unchanged).length, 2);
  unchanged.close();
  await writeFile(file, json);
  await restoreDatabase(storage, file);
  const current = openDatabase(live, true);
  t.after(() => current.close());
  assert.equal(items(current).length, 1);
  const { selected, edits } = overlay(current).draft;
  assert.deepEqual({ selected, edits }, draft);
});

test("Deduplication reuses unchanged content and prunes obsolete and duplicate copies", async (t) => {
  const { storage, create, archives } = await fixture(t);
  const now = Date.parse("2026-12-01T09:00:00Z");
  t.mock.timers.enable({ apis: ["Date"], now });
  create("Original");
  const initial = await backupDatabase(storage);
  const duplicate = join(
    storage.backupDir,
    "workspace-2026-01-01T00-00-00.000Z-aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
  );
  await cp(initial.path, duplicate, { recursive: true });

  t.mock.timers.tick(1000);
  const again = await backupDatabase(storage, "scheduled");
  assert.equal(initial.path, again.path);
  assert.equal(
    (await backupStatus(storage)).lastSuccess,
    new Date(now + 1000).toISOString(),
  );
  assert.deepEqual(await archives(), [basename(initial.path)]);
  create("Changed");
  t.mock.timers.tick(1000);
  const changed = await backupDatabase(storage);
  assert.notEqual(changed.path, initial.path);
  assert.deepEqual(await archives(), [basename(changed.path)]);
});

test("Corruption or loss of retained content prevents replacing the catalog", async (t) => {
  const { storage, create } = await fixture(t);
  create("Archived");
  const { path } = await backupDatabase(storage);
  const file = join(storage.backupDir, ".retention.json");
  const catalog = await readFile(file, "utf8");
  await writeFile(join(path, "workspace.sqlite"), "corrupt");
  await assert.rejects(backupDatabase(storage), /checksum/);
  await rm(path, { recursive: true });
  await assert.rejects(backupDatabase(storage), /Missing retained/);
  assert.equal(await readFile(file, "utf8"), catalog);
});

test("Hourly checks wait 24 hours after the last manual backup", async (t) => {
  const { storage, create } = await fixture(t);
  create("Daily");
  const now = Date.parse("2026-12-01T09:00:00Z");
  const hour = 3_600_000;
  t.mock.timers.enable({ apis: ["Date", "setInterval"], now });
  const backups = createBackups(storage);
  await backups.start();
  t.mock.timers.tick(2 * hour);
  const manual = await backups.manual();
  t.mock.timers.tick(23 * hour);
  await backups.stop();
  assert.equal((await backups.status()).lastSuccess, manual.lastSuccess);
  await backups.start();
  t.mock.timers.tick(hour);
  await backups.stop();
  assert.equal(
    (await backups.status()).lastSuccess,
    new Date(now + 26 * hour).toISOString(),
  );
});
