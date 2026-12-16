DROP INDEX items_attention;
ALTER TABLE items DROP COLUMN attention;
UPDATE items SET body = migrate_plan(body)
  WHERE json_extract(body, '$.attention') IN ('now', 'next', 'later');
ALTER TABLE items ADD COLUMN attention TEXT GENERATED ALWAYS AS (json_extract(body, '$.attention')) VIRTUAL NOT NULL
  CHECK (attention IN ('inbox', 'pinned', 'none'));
CREATE INDEX items_attention ON items(attention, lifecycle, deleted_at, attention_rank, id);

UPDATE operations SET result = migrate_plan(result) WHERE result LIKE '%"attention"%';
UPDATE operations SET changes = migrate_plan(changes) WHERE changes LIKE '%"attention"%';
-- Schema conversion is not an edit to the shared review draft.
CREATE TEMP TABLE previous_review AS SELECT review_revision FROM meta;
UPDATE change_sets SET data = migrate_plan(data) WHERE data LIKE '%"attention"%';
UPDATE meta SET review_revision = (SELECT review_revision FROM previous_review);
DROP TABLE previous_review;
