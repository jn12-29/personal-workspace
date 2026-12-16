import { once } from "node:events";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import express from "express";
import { workspaceApp } from "../../workspace/server/main.ts";
import { network } from "../../workspace/server/network.ts";
import { startAgent } from "../../workspace/server/agent.ts";
import { openStore } from "../../knowledge/server/storage.ts";
import { createBackups } from "../server/backup.ts";
import { migrate } from "../server/db.ts";

export async function serve(
  storage,
  { port, assetDir = "", agentEnabled = false, deny = false },
) {
  await mkdir(storage.dataDir, { recursive: true });
  const db = openStore(join(storage.dataDir, "workspace.sqlite"), ":memory:");
  migrate(db);
  const config = network({ WORKSPACE_PORT: String(port) });
  if (deny) config.allowedIps = [];
  const backups = createBackups(storage);
  const app = workspaceApp(db, "production", config, backups);
  if (assetDir) app.use(express.static(assetDir));
  const agent = agentEnabled
    ? await startAgent(db, "production", storage.dataDir)
    : undefined;
  const server = app.listen(port, config.bind);
  await once(server, "listening");
  return {
    origin: "http://127.0.0.1:" + port,
    async stop() {
      await backups.stop();
      await Promise.all(
        [server, agent]
          .filter(Boolean)
          .map((listener) => new Promise((resolve) => listener.close(resolve))),
      );
      db.close();
    },
  };
}
