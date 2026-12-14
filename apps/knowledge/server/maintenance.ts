import { databaseFile } from "../../../packages/runtime/workspace.js";
import { DatabaseSync, backup } from "node:sqlite";
import { randomUUID } from "node:crypto";
import { join, resolve } from "node:path";
import { mkdir, rename, rm, stat, chmod } from "node:fs/promises";
import { lockData } from "../../../packages/runtime/lock.ts";
import { rebuildPublic } from "./publication.ts";
import { openStore, transaction, indexNote, allNotes } from "./storage.ts";
type Storage = { dataDir: string; backupDir: string };
function verify(db: DatabaseSync) {
  if (
    db.prepare("PRAGMA integrity_check").get()?.integrity_check !== "ok" ||
    !db.prepare("SELECT epoch FROM knowledge_meta").get()
  )
    throw Error("Invalid Knowledge snapshot");
  db.prepare("SELECT id FROM releases LIMIT 1").get();
  db.prepare("SELECT id FROM blobs LIMIT 1").get();
}
export async function snapshot(c: Storage) {
  await mkdir(c.backupDir, { recursive: true, mode: 0o700 });
  const file = join(
    c.backupDir,
    "knowledge-" +
      new Date().toISOString().replaceAll(":", "-") +
      "-" +
      randomUUID().slice(0, 8) +
      ".sqlite",
  );
  const db = new DatabaseSync(join(c.dataDir, databaseFile), {
    readOnly: true,
  });
  try {
    await backup(db, file + ".tmp");
    const copy = new DatabaseSync(file + ".tmp", { readOnly: true });
    try {
      verify(copy);
    } finally {
      copy.close();
    }
    await rename(file + ".tmp", file);
    return file;
  } finally {
    db.close();
    await rm(file + ".tmp", { force: true });
  }
}
export async function restore(c: Storage, file: string, projection: string) {
  const unlock = await lockData(c.dataDir),
    target = join(c.dataDir, databaseFile);
  try {
    if (resolve(target) === resolve(file)) throw Error("Choose a backup file");
    const src = new DatabaseSync(file, { readOnly: true });
    try {
      verify(src);
    } finally {
      src.close();
    }
    const existing = await stat(target).catch((e) => {
      if (e.code !== "ENOENT") throw e;
    });
    const previous = existing ? await snapshot(c) : null;
    const db = openStore(target, projection);
    try {
      db.prepare("ATTACH DATABASE ? AS snapshot").run(resolve(file));
      transaction(db, () => {
        copyKnowledge(db);
        db.exec(
          "DELETE FROM knowledge_meta; INSERT INTO knowledge_meta SELECT * FROM snapshot.knowledge_meta",
        );
        db.prepare("UPDATE knowledge_meta SET epoch=?").run(randomUUID());
        rebuildPublic(db);
      });
    } finally {
      db.close();
    }
    await chmod(projection, 0o640);
    return { target, previous };
  } finally {
    await unlock();
  }
}

export function copyKnowledge(db: DatabaseSync) {
  for (const table of [
    "notes",
    "revisions",
    "commands",
    "history",
    "changes",
    "blobs",
    "documents",
    "releases",
  ])
    db.exec(
      "DELETE FROM main." +
        table +
        "; INSERT INTO main." +
        table +
        " SELECT * FROM snapshot." +
        table,
    );
  db.exec("DELETE FROM search");
  for (const n of allNotes(db).values()) indexNote(db, n);
}
