import assert from "node:assert/strict";
import { readdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";
import { openDatabase } from "../../planner/server/db.ts";
import { services } from "./services.ts";

test("Workspace backs up both modules locally and can retry after a failed request", async (t) => {
  const service = await services();
  t.after(service.stop);
  const url = service.origin + "/api/backup";
  const request = () =>
    fetch(url, {
      method: "POST",
      headers: { Origin: service.origin, "Content-Type": "application/json" },
      body: "{}",
    });
  const initial = await (await fetch(url)).json();
  assert.ok(initial.lastSuccess);
  const [name] = (await readdir(service.backupDir)).filter((entry) =>
    entry.startsWith("workspace-"),
  );
  const manifest = JSON.parse(
    await readFile(join(service.backupDir, name, "manifest.json"), "utf8"),
  );
  assert.equal(manifest.reason, "scheduled");

  const saved = service.backupDir + "-saved";
  await rename(service.backupDir, saved);
  await writeFile(service.backupDir, "not a directory");
  assert.equal((await request()).status, 500);
  const failed = await (await fetch(url)).json();
  assert.ok(failed.lastError);
  assert.equal(failed.lastSuccess, initial.lastSuccess);
  await unlink(service.backupDir);
  await rename(saved, service.backupDir);

  const responses = await Promise.all([request(), request()]);
  for (const response of responses) {
    assert.equal(response.status, 200);
    const status = await response.json();
    assert.ok(status.lastSuccess);
    assert.equal(status.lastError, null);
  }
  assert.equal((await (await fetch(url)).json()).lastError, null);
  const snapshots = (await readdir(service.backupDir)).filter((name) =>
    name.startsWith("workspace-"),
  );
  assert.equal(snapshots.length, 1);
  const snapshot = openDatabase(
    join(service.backupDir, snapshots[0], "workspace.sqlite"),
    true,
  );
  try {
    assert.ok(
      snapshot.prepare("SELECT id FROM items WHERE id = ?").get(service.pid),
    );
    assert.ok(
      snapshot.prepare("SELECT epoch FROM knowledge_meta").get()?.epoch,
    );
  } finally {
    snapshot.close();
  }
});
