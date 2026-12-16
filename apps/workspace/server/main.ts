import { backlinks, search } from "./queries.ts";
import express from "express";
import { once } from "node:events";
import { unlink } from "node:fs/promises";
import { join } from "node:path";
import { installRoutes } from "../../../packages/runtime/install.js";
import { lockData } from "../../../packages/runtime/lock.ts";
import { api as plannerApi } from "../../planner/server/api.ts";
import { startAgent } from "../../planner/server/agent.ts";
import { api as knowledgeApi, errors } from "../../knowledge/server/api.ts";
import { publicOrigin, appDir } from "../../knowledge/server/config.ts";
import { serveAsset } from "../../knowledge/server/assets.ts";
import { storage, openWorkspace } from "./storage.ts";
import { fileURLToPath } from "node:url";
import { privateAccess } from "../../../packages/runtime/access.js";
import { listenAddresses } from "../../../packages/runtime/config.js";
import { network } from "./network.ts";
import { createBackups, restoreDatabase } from "../../planner/server/backup.ts";
import { rebuildPublic } from "../../knowledge/server/publication.ts";
import { transaction } from "../../../packages/runtime/transaction.ts";
import type { Server } from "node:http";

export async function serve(dev?: {
  port: number;
  server: Server;
  copyFrom?: string;
  mount: (app: express.Express) => Promise<() => Promise<void>>;
}) {
  const workspace = dev
    ? network({ WORKSPACE_PORT: String(dev.port) })
    : network();
  const mode = dev ? "development" : "production";
  const { bind, port, loopbackProxyOrigins } = workspace;
  process.umask(0o077);
  if (dev?.copyFrom) {
    const { previousPath } = await restoreDatabase(storage, dev.copyFrom, {
      workspace: true,
    });
    // The retained pre-restore snapshot already protects the previous dev copy.
    if (previousPath) await unlink(previousPath);
  }
  const unlock = await lockData(storage.dataDir);
  const db = openWorkspace();
  if (dev?.copyFrom) transaction(db, () => rebuildPublic(db));
  const agent = await startAgent(db, mode, storage.dataDir);
  const app = express();
  app.disable("x-powered-by");
  app.use(privateAccess(workspace, !!dev));
  app.use((req, res, next) => {
    res.set({
      "Cache-Control": "no-store",
      "Content-Security-Policy":
        "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; worker-src 'self' blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
    });
    if (req.path === "/origins") {
      const host = req.headers.host?.toLowerCase();
      const origin =
        loopbackProxyOrigins.find((url: URL) => url.host === host)?.origin ??
        "http://" + host;
      res.json({ planner: origin, knowledge: origin + "/knowledge" });
      return;
    }
    next();
  });
  const knowledge = express.Router();
  installRoutes(knowledge, appDir, "knowledge");
  knowledge.use("/api/agent", knowledgeApi(db, publicOrigin));
  knowledge.get("/n/:id", (req, res) =>
    res.redirect("/#knowledge/" + encodeURIComponent(req.params.id)),
  );
  knowledge.get("/", (_req, res) => res.redirect("/#knowledge/"));
  app.use("/knowledge", knowledge);
  app.get("/a/:id", (req, res) => serveAsset(db, "blobs", req.params.id, res));
  app.use(errors);
  installRoutes(
    app,
    fileURLToPath(new URL("../../planner/", import.meta.url)),
    "planner",
  );
  app.get("/api/projects/by-note/:note", (req, res) => {
    res.json(backlinks(db, req.params.note));
  });
  app.get("/api/search/workspace", (req, res) => {
    const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
    res.json(q ? search(db, q) : []);
  });
  const backups = createBackups(storage);
  app.use("/api", plannerApi(db, mode, backups));
  let closeVite: (() => Promise<void>) | undefined;
  let listeners: Server[];
  if (dev) {
    closeVite = await dev.mount(app);
    dev.server.on("request", app);
    listeners = [dev.server];
  } else {
    app.get("/pdf/:id", (_req, res) =>
      res.sendFile(join(appDir, "dist/index.html")),
    );
    app.use("/pdfjs", express.static(join(appDir, "dist/pdfjs")));
    app.use(
      express.static(fileURLToPath(new URL("../dist/", import.meta.url)), {
        cacheControl: false,
      }),
    );
    app.use("/assets", express.static(join(appDir, "dist/assets")));
    listeners = listenAddresses(workspace).map((address) =>
      app.listen(port, address),
    );
    await Promise.all(listeners.map((listener) => once(listener, "listening")));
  }
  if (!dev) await backups.start();
  console.log("Workspace http://" + bind + ":" + port);
  if (dev) console.log("开发数据", storage.dataDir);
  async function stop() {
    await backups.stop();
    await closeVite?.();
    await Promise.all(
      [...listeners, agent].map(
        (server) => new Promise<void>((done) => server.close(() => done())),
      ),
    );
    db.close();
    await unlock();
  }
  process.once("SIGTERM", stop);
  process.once("SIGINT", stop);
}

if (import.meta.main) await serve();
