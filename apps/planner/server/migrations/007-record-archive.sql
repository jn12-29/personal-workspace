CREATE INDEX records_archive ON records(
  coalesce(json_extract(data, '$.archived'), 0), created_at DESC, id
) WHERE deleted_at IS NULL;
