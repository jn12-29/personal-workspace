import assert from "node:assert/strict";
import { readdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";
import { services } from "./services.ts";

test("Workspace starts automatic backups and reports failure and recovery through HTTP", async (t) => {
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
  const [name] = (await readdir(service.backupDir)).filter((entry) =>
    entry.startsWith("workspace-"),
  );
  const manifest = JSON.parse(
    await readFile(join(service.backupDir, name, "manifest.json"), "utf8"),
  );
  assert.equal(manifest.reason, "scheduled");
  assert.equal(initial.lastSuccess, manifest.at);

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
  const recovered = await (await fetch(url)).json();
  assert.equal(recovered.lastError, null);
  assert.ok(recovered.lastSuccess > initial.lastSuccess);
  for (const response of responses) {
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), recovered);
  }
});
