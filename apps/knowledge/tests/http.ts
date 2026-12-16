import express from "express";
import { join } from "node:path";
import { openWorkspace, storage } from "../../workspace/server/storage.ts";
import { workspaceApp } from "../../workspace/server/main.ts";
import { network } from "../../workspace/server/network.ts";
import { createBackups } from "../../planner/server/backup.ts";
import { appDir } from "../server/config.ts";
import { mkdirSync } from "node:fs";
mkdirSync(storage.dataDir, { recursive: true });
const c = network({ WORKSPACE_PORT: process.env.WORKSPACE_PORT });
const app = workspaceApp(
  openWorkspace(),
  "development",
  c,
  createBackups(storage),
);
const dist = join(appDir, "dist");
app.use(express.static(dist, { index: "index.html" }));
app.get(["/n/:id", "/pdf/:id"], (_req, res) =>
  res.sendFile(join(dist, "index.html")),
);

app.listen(c.port, c.bind);
