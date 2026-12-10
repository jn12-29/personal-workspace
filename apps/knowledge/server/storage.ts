import { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";
import type { Note, Notes, Suggestion } from "../shared/model.ts";
import { missing } from "../shared/model.ts";
export { transaction } from "../../../packages/runtime/transaction.ts";

export function openStore(path: string, projection: string) {
  const db = new DatabaseSync(path, { timeout: 5000 });
  db.exec("PRAGMA journal_mode=DELETE; PRAGMA synchronous=FULL");
  const schema = Number(db.prepare("PRAGMA user_version").get()!.user_version);
  if (schema > 1) {
    db.close();
    throw Error("Database requires a newer Knowledge release");
  }
  db.prepare("ATTACH DATABASE ? AS public").run(projection);
  db.exec(`
    PRAGMA main.user_version=1;
    PRAGMA public.secure_delete=ON;
    CREATE TABLE IF NOT EXISTS meta(epoch TEXT NOT NULL, revision INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS notes(id TEXT PRIMARY KEY,data TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS revisions(id TEXT, version INTEGER, data TEXT, PRIMARY KEY(id,version));
    CREATE TABLE IF NOT EXISTS commands(id TEXT PRIMARY KEY,input TEXT,result TEXT);
    CREATE TABLE IF NOT EXISTS history(id TEXT PRIMARY KEY,version INTEGER,data TEXT);
    CREATE TABLE IF NOT EXISTS changes(id TEXT PRIMARY KEY,data TEXT);
    CREATE TABLE IF NOT EXISTS blobs(id TEXT PRIMARY KEY,name TEXT,type TEXT,bytes BLOB);
    CREATE TABLE IF NOT EXISTS documents(name TEXT PRIMARY KEY,body TEXT,version TEXT);
    CREATE TABLE IF NOT EXISTS releases(id TEXT PRIMARY KEY,data TEXT);
    CREATE VIRTUAL TABLE IF NOT EXISTS search USING fts5(id UNINDEXED,content, tokenize='trigram');
    CREATE TABLE IF NOT EXISTS public.articles(id TEXT PRIMARY KEY,data TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS public.topics(id TEXT PRIMARY KEY,data TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS public.assets(id TEXT PRIMARY KEY,name TEXT,type TEXT,bytes BLOB);
  `);
  if (!db.prepare("SELECT 1 FROM meta").get())
    db.prepare("INSERT INTO meta VALUES(?,0)").run(randomUUID());
  return db;
}
export function head(db: DatabaseSync) {
  return db.prepare("SELECT epoch,revision FROM meta").get() as {
    epoch: string;
    revision: number;
  };
}
export function allNotes(db: DatabaseSync): Notes {
  return new Map(
    db
      .prepare("SELECT id,data FROM notes")
      .all()
      .map((r) => [String(r.id), JSON.parse(String(r.data))]),
  );
}
export function allChanges(db: DatabaseSync): Suggestion[] {
  return db
    .prepare("SELECT data FROM changes ORDER BY rowid")
    .all()
    .map((r) => JSON.parse(String(r.data)));
}
export function putChange(db: DatabaseSync, s: Suggestion) {
  db.prepare(
    "INSERT INTO changes VALUES(?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data",
  ).run(s.id, JSON.stringify(s));
}
export function version(db: DatabaseSync, id: string, v: number): Note {
  const row = db
    .prepare("SELECT data FROM revisions WHERE id=? AND version=?")
    .get(id, v);
  if (!row?.data) missing("找不到该笔记修订");
  return JSON.parse(String(row.data));
}
export function indexNote(db: DatabaseSync, n: Note) {
  db.prepare("DELETE FROM search WHERE id=?").run(n.id);
  if (!n.deleted)
    db.prepare("INSERT INTO search VALUES(?,?)").run(n.id, searchText(n));
}
export function searchText(n: Note) {
  return [
    n.title,
    n.body,
    ...n.attributes.map(
      (a) => a.name + " " + (a.type === "label" ? a.value : a.target),
    ),
  ]
    .join("\n")
    .normalize("NFKC")
    .toLowerCase();
}
export function saveNote(
  db: DatabaseSync,
  id: string,
  n: Note | null,
  v: number,
) {
  if (n) {
    db.prepare(
      "INSERT INTO notes VALUES(?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data",
    ).run(id, JSON.stringify(n));
    indexNote(db, n);
  } else {
    db.prepare("DELETE FROM notes WHERE id=?").run(id);
    db.prepare("DELETE FROM search WHERE id=?").run(id);
  }
  db.prepare("INSERT INTO revisions VALUES(?,?,?)").run(
    id,
    v,
    n ? JSON.stringify(n) : null,
  );
}
