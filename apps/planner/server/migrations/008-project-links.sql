-- Preserve insertion order and the selected parent, including root membership.
CREATE TABLE project_links (
  project TEXT NOT NULL,
  note TEXT NOT NULL,
  parent TEXT
) STRICT;
CREATE UNIQUE INDEX project_link_identity ON project_links(project,note,ifnull(parent,''));
CREATE INDEX project_backlinks ON project_links(note);
INSERT INTO project_links(project,note,parent)
SELECT json_extract(j.value,'$.project'),json_extract(j.value,'$.note'),json_extract(j.value,'$.parent')
FROM workspace_settings s, json_each(s.value,'$.projectLinks') j ORDER BY j.key;
UPDATE workspace_settings SET value=json_remove(value,'$.projectLinks');
