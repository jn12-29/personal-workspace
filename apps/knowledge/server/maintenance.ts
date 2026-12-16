import type { DatabaseSync } from "node:sqlite";
import { indexNote, allNotes } from "./storage.ts";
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
