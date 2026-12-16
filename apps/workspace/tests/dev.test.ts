import assert from "node:assert/strict";
import { readdir } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";
import { services } from "./services.ts";

test("Development refreshes on restart unless explicitly reusing the previous copy", async (t) => {
  const service = await services();
  t.after(service.stop);
  const [snapshot] = (await readdir(service.backupDir)).filter((name) =>
    name.startsWith("workspace-"),
  );
  const origin = await service.devCopy(
    "--copy-from",
    join(service.backupDir, snapshot),
  );
  const bootstrap = async () => (await fetch(origin + "/api/bootstrap")).json();
  const first = await bootstrap();
  assert.ok(first.items.length);
  await service.devCopy("--reuse");
  assert.equal((await bootstrap()).epoch, first.epoch);
  await service.devCopy();
  const fresh = await bootstrap();
  assert.notEqual(fresh.epoch, first.epoch);
  assert.deepEqual(fresh.items, first.items);
  assert.ok((await (await fetch(origin + "/api/backup")).json()).lastSuccess);
});
