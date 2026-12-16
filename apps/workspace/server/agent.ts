import { once } from "node:events";
import { chmod, lstat, mkdir, stat, unlink } from "node:fs/promises";
import { createServer } from "node:http";
import { dirname } from "node:path";
import express from "express";
import type { DatabaseSync } from "node:sqlite";
import { agentSocketPath } from "../../../packages/runtime/workspace.js";
import { agentRoutes, plannerDescription } from "../../planner/server/agent.ts";
import {
  formatError,
  jsonRequests,
  notFound,
} from "../../planner/server/http-json.ts";
import {
  api as knowledgeApi,
  errors,
  knowledgeDescription,
} from "../../knowledge/server/api.ts";
import { publicOrigin } from "../../knowledge/server/config.ts";
import pkg from "../package.json" with { type: "json" };
export type Mode = "development" | "production";

export function serviceInfo(mode: Mode) {
  return { product: "Personal Workspace", version: pkg.version, mode };
}
export function workspaceAgent(db: DatabaseSync, mode: Mode) {
  const router = express.Router();
  router.get("/describe", (_req, res) =>
    res.json({
      ...serviceInfo(mode),
      guide: "/install/agent-guide",
      modules: {
        planner: plannerDescription(),
        knowledge: knowledgeDescription(),
      },
    }),
  );
  router.use("/knowledge", knowledgeApi(db, publicOrigin), errors);
  router.use("/planner", jsonRequests, agentRoutes(db, mode));
  router.use(notFound, formatError);
  return router;
}

// The caller holds the workspace lock. A leftover socket cannot be live.
export async function startAgent(
  db: DatabaseSync,
  mode: Mode,
  dataDir: string,
) {
  const path = agentSocketPath(dataDir);
  if (Buffer.byteLength(path) > 103)
    throw new Error(
      "The Agent socket path is too long. Use a shorter data directory.",
    );
  const owner = process.geteuid?.();
  const data = await stat(dataDir);
  if (data.uid !== owner || data.mode & 0o022)
    throw new Error(
      "The Agent data directory must be owned by the service user and writable by that user only.",
    );
  const directory = dirname(path);
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const privateDir = await lstat(directory);
  if (
    !privateDir.isDirectory() ||
    privateDir.uid !== owner ||
    privateDir.mode & 0o077
  )
    throw new Error(
      "The Agent socket directory must be private and owned by the service user.",
    );

  const stale = await lstat(path).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "ENOENT") throw error;
    return undefined;
  });
  if (stale) {
    if (!stale.isSocket() || stale.uid !== owner)
      throw new Error("The Agent socket path is occupied by another file.");
    await unlink(path);
  }

  const app = express();
  app.set("env", "production");
  app.disable("x-powered-by");
  app.use("/api/agent", workspaceAgent(db, mode));
  app.use(notFound, formatError);
  const server = createServer(app);
  server.listen(path);
  await once(server, "listening");
  try {
    await chmod(path, 0o600);
  } catch (error) {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    throw error;
  }
  return server;
}
