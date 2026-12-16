import express from "express";
import { DatabaseSync } from "node:sqlite";
import { join } from "node:path";
import {
  publicFile,
  publicPort,
  appDir,
} from "../../knowledge/server/config.ts";
import { serveAsset } from "../../knowledge/server/assets.ts";
import { Problem } from "../../knowledge/shared/model.ts";
const db = new DatabaseSync(publicFile, { readOnly: true, timeout: 5000 });
const app = express();
app.disable("x-powered-by");
app.use((_req, res, next) => {
  res.set({
    "Cache-Control": "no-store",
    "CDN-Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "Content-Security-Policy":
      "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
  });
  next();
});
const list = (table: "topics" | "articles") =>
  db
    .prepare(
      "SELECT id,json_extract(data,'$.title') AS title FROM " +
        table +
        " ORDER BY title",
    )
    .all();
app.get("/catalog", (req, res) => {
  const q = String(req.query.q ?? "")
    .trim()
    .toLowerCase();
  const articles = q
    ? db
        .prepare(
          "SELECT id,json_extract(data,'$.title') AS title FROM articles WHERE instr(lower(json_extract(data,'$.title')||json_extract(data,'$.body')),?)>0",
        )
        .all(q)
    : list("articles");
  res.json({ articles, topics: list("topics") });
});
const dist = join(appDir, "reader-dist");
for (const [route, table] of [
  ["n", "articles"],
  ["t", "topics"],
]) {
  const get = (id: string) =>
    db.prepare("SELECT data FROM " + table + " WHERE id=?").get(id);
  app.get("/read/" + route + "/:id", (req, res) => {
    const r = get(String(req.params.id));
    if (!r) {
      res.sendStatus(404);
      return;
    }
    const data = JSON.parse(String(r.data));
    if (route === "n")
      data.files = data.assets.map((id: string) =>
        db.prepare("SELECT id,name,type FROM assets WHERE id=?").get(id),
      );
    res.json(data);
  });
  app.get("/" + route + "/:id", (req, res) => {
    if (!get(String(req.params.id))) {
      res.status(404).send("该内容尚未公开或已撤回");
      return;
    }
    res.sendFile(join(dist, "index.html"));
  });
}
app.get("/pdf/:id", (req, res) => {
  if (
    !db
      .prepare("SELECT 1 FROM assets WHERE id=? AND type='application/pdf'")
      .get(req.params.id)
  ) {
    res.sendStatus(404);
    return;
  }
  res.sendFile(join(dist, "index.html"));
});
app.get("/a/:id", (req, res) => {
  try {
    serveAsset(db, "assets", req.params.id, res);
  } catch (e) {
    if (e instanceof Problem) res.status(e.status).send(e.message);
    else throw e;
  }
});
app.use(express.static(dist, { cacheControl: false }));
const server = app.listen(publicPort, "127.0.0.1", () =>
  console.log("Knowledge Reader listening on 127.0.0.1:" + publicPort),
);
process.once("SIGTERM", () => server.close(() => db.close()));
