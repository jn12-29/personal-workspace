import type { DatabaseSync } from "node:sqlite";
import { search as notes } from "../../knowledge/server/queries.ts";
import { search as items } from "../../planner/server/queries.ts";
import { recordPage } from "../../planner/server/records.ts";

export function backlinks(db: DatabaseSync, note: string) {
  return db
    .prepare(
      `SELECT l.project,l.parent,i.title
    FROM project_links l JOIN items i ON i.id=l.project
    WHERE l.note=? AND i.deleted_at IS NULL ORDER BY l.rowid`,
    )
    .all(note);
}

export function search(db: DatabaseSync, q: string) {
  const limit = 8;
  return [
    ...items(db, q, "active", 0)
      .rows.slice(0, limit)
      .map(({ item }) => ({
        kind: "item" as const,
        id: item.id,
        title: item.title,
      })),
    ...recordPage(db, { query: q, scope: "visible", limit }).rows.map(
      ({ id, excerpt, archived }) => ({
        kind: "record" as const,
        id,
        title: excerpt,
        archived,
      }),
    ),
    ...notes(db, q, false)
      .slice(0, limit)
      .map(({ id, title }) => ({ kind: "note" as const, id, title })),
  ];
}
