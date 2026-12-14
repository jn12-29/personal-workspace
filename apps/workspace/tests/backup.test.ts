import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { once } from "node:events";
import {
  mkdir,
  readFile,
  readdir,
  rename,
  stat,
  writeFile,
} from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { promisify } from "node:util";
import express from "express";
import { openStore } from "../../knowledge/server/storage.ts";
import { api } from "../../planner/server/api.ts";
import { backupStatus, requestBackup } from "../../planner/server/backup.ts";
import { migrate, openDatabase } from "../../planner/server/db.ts";
import { scenario, temporary } from "../../planner/tests/helpers.ts";

const old = {
  lastSuccess: "2025-01-01T00:00:00.000Z",
  lastError: null,
  copiedAt: null,
};

async function fixture() {
  const tmp = await temporary();
  const storage = {
    dataDir: join(tmp.directory, "Data"),
    backupDir: tmp.backupDir,
    requestFile: join(tmp.directory, "backup.request"),
    statusFile: join(tmp.directory, "backup-status.json"),
  };
  await mkdir(storage.dataDir);
  await writeFile(storage.statusFile, JSON.stringify(old));
  return { ...tmp, storage };
}

test("An unchanged successful status cannot acknowledge a request without a worker", async (t) => {
  const { storage, dispose } = await fixture();
  t.after(dispose);
  await assert.rejects(requestBackup(storage), /worker did not respond/);
  assert.equal(await readFile(storage.requestFile, "utf8"), "backup");
  assert.deepEqual(await backupStatus(storage), old);
});

test("Concurrent requests share a worker result and recover after a failed snapshot", async (t) => {
  const { storage, directory, dispose } = await fixture();
  const db = openStore(join(storage.dataDir, "workspace.sqlite"), ":memory:");
  migrate(db);
  const id = scenario(db).create("Snapshot");
  const app = express();
  app.use("/api", api(db, "production", storage));
  const server = app.listen(0, "127.0.0.1");
  t.after(async () => {
    await server[Symbol.asyncDispose]();
    db.close();
    await dispose();
  });
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const url = "http://127.0.0.1:" + address.port + "/api/backup";
  const request = () =>
    fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    });
  const worker = (backupDir: string) =>
    promisify(execFile)(process.execPath, ["server/maintenance.ts", "backup"], {
      env: {
        WORKSPACE_HOME: directory,
        WORKSPACE_BACKUPS: backupDir,
        WORKSPACE_BACKUP_STATUS: storage.statusFile,
      },
    });
  async function consumeRequest() {
    const consumed = storage.requestFile + ".consumed";
    for (let i = 0; i < 100; i++) {
      try {
        if ((await readFile(storage.requestFile, "utf8")) === "backup") {
          await rename(storage.requestFile, consumed);
          return;
        }
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      }
      await delay(20);
    }
    assert.fail("The application did not signal the backup worker");
  }

  const failed = request();
  await consumeRequest();
  const unusable = join(directory, "not-a-directory");
  await writeFile(unusable, "file");
  await assert.rejects(worker(unusable));
  assert.equal((await failed).status, 500);
  const error = await backupStatus(storage);
  assert.equal(error.lastSuccess, old.lastSuccess);
  assert.ok(error.lastError);
  assert.ok((await (await fetch(url)).json()).lastError);

  const first = request();
  await consumeRequest();
  const accepted = once(server, "request");
  const second = request();
  await accepted;
  const { stdout } = await worker(storage.backupDir);
  const status = await backupStatus(storage);
  assert.ok(status.lastSuccess && status.lastSuccess !== old.lastSuccess);
  assert.equal(status.lastError, null);
  for (const response of await Promise.all([first, second])) {
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), status);
  }
  assert.deepEqual(await (await fetch(url)).json(), status);
  await assert.rejects(stat(storage.requestFile), { code: "ENOENT" });
  assert.equal(
    (await readdir(storage.backupDir)).filter((name) =>
      name.startsWith("workspace-"),
    ).length,
    1,
  );
  const snapshot = openDatabase(join(stdout.trim(), "workspace.sqlite"), true);
  try {
    assert.equal(snapshot.prepare("SELECT id FROM items").get()?.id, id);
    assert.ok(
      snapshot.prepare("SELECT epoch FROM knowledge_meta").get()?.epoch,
    );
  } finally {
    snapshot.close();
  }
});
