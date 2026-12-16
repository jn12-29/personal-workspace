import express from "express";
import type { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { z } from "zod";

import { envelope, id, conflict, Problem } from "../shared/model.ts";
import { command, operation } from "./commands.ts";
import { context, overview, search, workspace } from "./queries.ts";
import { allChanges, allNotes, head, transaction, version } from "./storage.ts";
import { overlay } from "./review.ts";
import { serveAsset } from "./assets.ts";

export function errors(
  err: Error,
  _req: express.Request,
  res: express.Response,
  _next: express.NextFunction,
) {
  if (err instanceof Problem) {
    res
      .status(err.status)
      .json({ code: err.code, message: err.message, details: err.details });
    return;
  }
  if (err instanceof z.ZodError) {
    res.status(400).json({
      code: "INVALID_INPUT",
      message: "输入格式有误",
      issues: err.issues,
    });
    return;
  }
  const status =
    "status" in err && typeof err.status === "number" ? err.status : 500;
  if (status === 500) console.error(err);
  res.status(status).json({
    code: status === 500 ? "INTERNAL" : "INVALID_INPUT",
    message: status === 500 ? "服务内部错误" : "请求格式或大小有误",
  });
}
export function knowledgeDescription() {
  const prefix = "/api/agent/knowledge";
  return {
    reads: [
      "/workspace",
      "/overview.md",
      "/context",
      "/search",
      "/revisions/:id/:v",
      "/changes",
      "/history",
      "/assets/:id",
      "/download/:id",
      "/documents/:name",
    ].map((path) => prefix + path),
    writes: {
      preview: { path: prefix + "/preview", schema: "envelope" },
      apply: { path: prefix + "/apply", schema: "envelope" },
      upload: { path: prefix + "/upload" },
      documentUpdate: { path: prefix + "/documents/:name" },
    },
    schemas: {
      operation: z.toJSONSchema(operation),
      envelope: z.toJSONSchema(envelope),
    },
  };
}
export function api(db: DatabaseSync, publicOrigin: string) {
  const r = express.Router();
  r.use((_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });
  r.get("/workspace", (req, res) =>
    res.json(
      req.query.limit === "1"
        ? head(db)
        : { ...workspace(db, req.query.scope === "pending"), publicOrigin },
    ),
  );
  r.get("/overview.md", (_req, res) =>
    res.type("text/markdown").send(overview(db)),
  );
  r.get("/context", (req, res) =>
    res.json(
      context(db, String(req.query.q ?? ""), req.query.scope === "pending"),
    ),
  );
  r.get("/search", (req, res) =>
    res.json(
      search(db, String(req.query.q ?? ""), req.query.scope === "pending"),
    ),
  );
  r.get("/revisions/:id/:v", (req, res) =>
    res.json(version(db, req.params.id, Number(req.params.v))),
  );
  r.get("/changes", (_req, res) => {
    const items = allChanges(db),
      formal = allNotes(db),
      { views, conflicts, notes } = overlay(db, formal, items);
    const names = Object.fromEntries(
      [...notes.values()].map((n) => [n.id, n.title]),
    );
    const assets = Object.fromEntries(
      db
        .prepare("SELECT id,name FROM blobs")
        .all()
        .map((a) => [a.id, a.name]),
    );
    res.json({
      ...head(db),
      items: items.map((s) => ({ ...s, ...views.get(s.id) })),
      conflicts,
      names,
      assets,
    });
  });
  r.get("/history", (_req, res) =>
    res.json(
      db
        .prepare(
          "SELECT id,version,data FROM history ORDER BY version DESC LIMIT 200",
        )
        .all()
        .map((r) => ({
          id: r.id,
          version: r.version,
          notes: JSON.parse(String(r.data)).notes.map(
            (d: {
              id: string;
              before?: { title: string };
              after?: { title: string };
            }) => ({ id: d.id, title: d.after?.title ?? d.before?.title }),
          ),
        })),
    ),
  );
  r.get("/assets/:id", (req, res) =>
    serveAsset(db, "blobs", req.params.id, res),
  );
  r.get("/download/:id", (req, res) => {
    const row = db
      .prepare("SELECT name,type,bytes FROM blobs WHERE id=?")
      .get(req.params.id);
    if (!row) throw new Problem(404, "NOT_FOUND", "附件不存在");
    res.json({
      name: row.name,
      type: row.type,
      base64: Buffer.from(row.bytes as Uint8Array).toString("base64"),
    });
  });
  r.post("/upload", express.json({ limit: "34mb" }), (req, res) => {
    const a = z
      .strictObject({
        id,
        name: z.string().min(1).max(255),
        type: z.string().max(150),
        base64: z.base64().max(32 * 1024 * 1024),
      })
      .parse(req.body);
    const bytes = Buffer.from(a.base64, "base64");
    const old = db
      .prepare("SELECT name,type,bytes FROM blobs WHERE id=?")
      .get(a.id);
    if (
      old &&
      (old.name !== a.name ||
        old.type !== a.type ||
        !bytes.equals(old.bytes as Uint8Array))
    )
      conflict("附件 ID 已用于其他文件");
    if (!old)
      db.prepare("INSERT INTO blobs VALUES(?,?,?,?)").run(
        a.id,
        a.name,
        a.type,
        bytes,
      );
    res.json({ id: a.id, name: a.name, type: a.type, size: bytes.length });
  });
  r.use(express.json({ limit: "16mb" }));
  for (const path of ["apply", "preview"])
    r.post("/" + path, (req, res) =>
      res.json(command(db, req.body, path === "preview")),
    );
  const documentName = z.enum(["AGENTS.md", "MEMORY.md"]);
  const getDoc = (name: string) =>
    db.prepare("SELECT * FROM documents WHERE name=?").get(name) ?? {
      name,
      version: head(db).epoch,
      body:
        name === "MEMORY.md"
          ? "# 知识组织与表达偏好\n"
          : readFileSync(
              new URL("../agent-workspace/AGENTS.md", import.meta.url),
              "utf8",
            ),
    };
  r.get("/documents/:name", (req, res) =>
    res.json(getDoc(documentName.parse(req.params.name))),
  );
  r.post("/documents/:name", (req, res) => {
    const name = documentName.parse(req.params.name),
      input = z
        .strictObject({ body: z.string().max(100000), version: id })
        .parse(req.body);
    res.json(
      transaction(db, () => {
        const doc = getDoc(name);
        if (doc.body === input.body) return doc;
        if (doc.version !== input.version) conflict("工作区文件已在别处编辑");
        db.prepare("INSERT OR REPLACE INTO documents VALUES(?,?,?)").run(
          name,
          input.body,
          randomUUID(),
        );
        return getDoc(name);
      }),
    );
  });
  r.use((_req, res) =>
    res.status(404).json({ code: "NOT_FOUND", message: "未知接口" }),
  );
  return r;
}
