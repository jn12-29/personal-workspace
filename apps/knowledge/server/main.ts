import { installRoutes } from "../../../packages/runtime/install.js";
import express from "express";
import { createServer } from "node:http";
import { createServer as secureServer } from "node:https";
import { chmodSync, readFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import {
  config,
  appDir,
  publicDir,
  publicFile,
  publicOrigin,
} from "./config.ts";
import { enforceAccess } from "../../../packages/runtime/access.js";
import { lockData } from "../../../packages/runtime/lock.ts";
import { openStore, indexNote, allNotes, transaction } from "./storage.ts";
import { snapshot, restore } from "./maintenance.ts";
import { api, errors } from "./api.ts";
import { serveAsset } from "./assets.ts";
process.umask(0o077);
const [task = "serve", arg, configPath] = process.argv.slice(2);
const c = config(task === "restore" ? configPath : arg);
mkdirSync(publicDir, { recursive: true, mode: 0o750 });
if (task === "backup") console.log(await snapshot(c));
else if (task === "restore") {
  if (!arg) throw Error("Specify the snapshot file");
  console.log(await restore(c, arg, publicFile));
} else {
  const unlock = await lockData(c.dataDir);
  const db = openStore(join(c.dataDir, "knowledge.sqlite"), publicFile);
  chmodSync(publicFile, 0o640);
  if (task === "reindex") {
    transaction(db, () => {
      db.exec("DELETE FROM search");
      for (const n of allNotes(db).values()) indexNote(db, n);
    });
    db.close();
    await unlock();
  } else if (task === "serve") {
    const app = express();
    app.disable("x-powered-by");
    app.disable("trust proxy");
    const net = enforceAccess(c, {
      tls: !!c.tls,
      proxyOrigin: c.bind === "127.0.0.1" ? c.loopbackProxyOrigin : undefined,
    });
    const local = enforceAccess(
      {
        bind: "127.0.0.1",
        port: c.port,
        allowedIps: ["127.0.0.1"],
        hostnames: ["localhost"],
      },
      { proxyOrigin: c.loopbackProxyOrigin },
    );
    app.use((req, res, next) =>
      (c.loopback && req.socket.localAddress === "127.0.0.1" ? local : net)(
        req,
        res,
        next,
      ),
    );
    app.use((_req, res, next) => {
      res.set(
        "Content-Security-Policy",
        "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
      );
      next();
    });
    installRoutes(app, appDir, "knowledge");
    app.get("/a/:id", (req, res) =>
      serveAsset(db, "blobs", req.params.id, res),
    );
    app.use("/api/agent", api(db, publicOrigin));
    const dist = join(appDir, "dist");
    app.use(express.static(dist, { index: "index.html" }));
    app.get(["/n/:id", "/pdf/:id"], (_req, res) =>
      res.sendFile(join(dist, "index.html")),
    );
    app.use(errors);
    const server = c.tls
      ? secureServer(
          {
            cert: readFileSync(c.tls.certFile),
            key: readFileSync(c.tls.keyFile),
          },
          app,
        )
      : createServer(app);
    server.listen(c.port, c.bind, () =>
      console.log("Personal Knowledge listening on " + c.bind + ":" + c.port),
    );
    const loop = c.loopback
      ? createServer(app).listen(c.port, "127.0.0.1")
      : undefined;
    async function stop() {
      await Promise.all(
        [server, loop]
          .filter((s) => !!s)
          .map((s) => new Promise<void>((done) => s.close(() => done()))),
      );
      db.close();
      await unlock();
    }
    process.once("SIGTERM", stop);
    process.once("SIGINT", stop);
  } else {
    db.close();
    await unlock();
    throw Error("Unknown command");
  }
}
