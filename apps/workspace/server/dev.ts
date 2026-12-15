import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import express from "express";
import { createServer as createViteServer } from "vite";

const { values } = parseArgs({
  options: {
    port: { type: "string", short: "p" },
    "copy-from": { type: "string" },
    help: { type: "boolean", short: "h" },
  },
});
if (values.help) {
  console.log(`npm run dev -- [--port PORT] [--copy-from PATH]
  --port, -p   起始端口，默认 5194，占用时逐个递增
  --copy-from  用可读的 workspace.sqlite 或快照目录刷新该端口的开发数据`);
  process.exit(0);
}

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
const root =
  process.env.WORKSPACE_DEV_HOME ??
  join(homedir(), "Library/Application Support/Personal Workspace/Development");
process.env.WORKSPACE_HOME = resolve(root, String(port));
for (const key of [
  "WORKSPACE_BACKUPS",
  "KNOWLEDGE_PUBLIC_DIR",
  "KNOWLEDGE_PUBLIC_ORIGIN",
  "KNOWLEDGE_PUBLIC_PORT",
])
  delete process.env[key];
process.env.KNOWLEDGE_ENV = "development";

const { serve } = await import("./main.ts");
const source = values["copy-from"];
await serve({
  server,
  port,
  copyFrom: source && resolve(process.env.INIT_CWD ?? process.cwd(), source),
  async mount(app) {
    const vite = await createViteServer({
      server: { middlewareMode: true, ws: { server } },
    });
    const pdf = dirname(
      fileURLToPath(import.meta.resolve("pdfjs-dist/package.json")),
    );
    app.use("/pdfjs", express.static(pdf));
    const web = fileURLToPath(new URL("../../knowledge/web/", import.meta.url));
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
