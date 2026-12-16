import { once } from "node:events";
import { readFile, realpath } from "node:fs/promises";
import { createServer } from "node:http";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import express from "express";
import { devSource } from "./dev-source.ts";
import { createServer as createViteServer } from "vite";

const { values } = parseArgs({
  options: {
    port: { type: "string", short: "p" },
    "copy-from": { type: "string" },
    reuse: { type: "boolean" },
    help: { type: "boolean", short: "h" },
  },
});
if (values.help) {
  console.log(`npm run dev -- [--port PORT] [--copy-from PATH | --reuse]
  默认每次启动都从正式库复制数据，仅操作开发副本。
  --port, -p   起始端口，默认 5194，占用时逐个递增
  --copy-from  用可读的 workspace.sqlite 或快照目录刷新该端口的开发数据
  --reuse      沿用该端口的开发数据，首次使用时创建空库`);
  process.exit(0);
}

if (values.reuse && values["copy-from"] !== undefined)
  throw Error("--reuse 与 --copy-from 不能同时使用。");

const server = createServer();
let port = Number(values.port ?? process.env.WORKSPACE_PORT ?? 5194);
if (!Number.isInteger(port) || port < 1 || port > 65535)
  throw Error("Expected a port between 1 and 65535");
for (;;) {
  try {
    server.listen(port, "127.0.0.1");
    await once(server, "listening");
    break;
  } catch (error) {
    if (
      (error as NodeJS.ErrnoException).code !== "EADDRINUSE" ||
      port === 65535
    )
      throw error;
    port++;
  }
}

// Select isolated paths before loading modules that resolve storage at import time.
const configuredHome = process.env.WORKSPACE_HOME;
const defaultHome = join(
  homedir(),
  "Library/Application Support/Personal Workspace",
);
const root = process.env.WORKSPACE_DEV_HOME ?? join(defaultHome, "Development");
process.env.WORKSPACE_HOME = resolve(root, String(port));
for (const key of [
  "WORKSPACE_BACKUPS",
  "KNOWLEDGE_PUBLIC_DIR",
  "KNOWLEDGE_PUBLIC_ORIGIN",
  "KNOWLEDGE_PUBLIC_PORT",
])
  delete process.env[key];
process.env.KNOWLEDGE_ENV = "development";

const { live } = await import("./storage.ts");
const { serve } = await import("./main.ts");
const current = await realpath(live).catch((error: NodeJS.ErrnoException) => {
  if (error.code !== "ENOENT") throw error;
});
if (
  current &&
  configuredHome &&
  current === resolve(configuredHome, "Data", "workspace.sqlite")
)
  throw Error("开发库不能与正式库共用同一文件。");
const source = values.reuse
  ? undefined
  : await devSource(values["copy-from"], configuredHome, defaultHome);
try {
  if (source && current && (await realpath(source.path)) === current)
    throw Error("复制来源不能是当前开发库。");
  await serve({
    server,
    port,
    copyFrom: source?.path,
    async mount(app) {
      const vite = await createViteServer({
        server: { middlewareMode: true, ws: { server } },
      });
      const pdf = dirname(
        fileURLToPath(import.meta.resolve("pdfjs-dist/package.json")),
      );
      app.use("/pdfjs", express.static(pdf));
      const web = fileURLToPath(
        new URL("../../knowledge/web/", import.meta.url),
      );
      app.get("/pdf/:id", async (req, res) => {
        const html = await readFile(join(web, "index.html"), "utf8");
        res.send(
          await vite.transformIndexHtml(
            req.path,
            html.replace("/main.tsx", "/@fs/" + web + "main.tsx"),
          ),
        );
      });
      app.use(vite.middlewares);
      return () => vite.close();
    },
  });
} finally {
  await source?.cleanup?.();
}
