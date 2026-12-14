import type { DatabaseSync } from "node:sqlite";

// Only the integrated service can create links. Existing dangling links remain removable.
export function validProjectTarget(
  db: DatabaseSync,
  target: { note: string; parent: string | null },
) {
  if (
    !db.prepare("SELECT 1 FROM sqlite_schema WHERE name='knowledge_meta'").get()
  )
    return false;
  return !!db
    .prepare(
      `WITH parents AS (
    SELECT json_extract(branch.value,'$.parent') AS id
    FROM notes n, json_each(n.data,'$.branches') branch
    WHERE n.id=:note AND NOT json_extract(n.data,'$.deleted')
  ), visible AS (
    SELECT id FROM parents WHERE id IS NULL OR EXISTS(
      SELECT 1 FROM notes p WHERE p.id=parents.id AND NOT json_extract(p.data,'$.deleted')
    )
  )
  SELECT 1 FROM visible WHERE id IS :parent
  UNION ALL SELECT 1 FROM parents WHERE :parent IS NULL AND NOT EXISTS(SELECT 1 FROM visible)
  LIMIT 1`,
    )
    .get({ note: target.note, parent: target.parent });
}
