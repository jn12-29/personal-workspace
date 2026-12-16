import test from "node:test";
import { context } from "../../knowledge/server/queries.ts";
import { search } from "../server/queries.ts";
import { review } from "../../planner/server/queries.ts";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { mkdir } from "node:fs/promises";
import { scenario, temporary } from "../../planner/tests/helpers.ts";
import {
  settings,
  transaction,
  head as plannerHead,
  openDatabase,
} from "../../planner/server/db.ts";
import { command } from "../../knowledge/server/commands.ts";
import {
  openStore,
  head as knowledgeHead,
} from "../../knowledge/server/storage.ts";

test("A shared transaction rolls back both domains and checks the selected note branch", (t) => {
  const db = openStore(":memory:", ":memory:");
  t.after(() => db.close());
  const { create, send } = scenario(db);
  const note = randomUUID(),
    parent = randomUUID();
  const project = create("Research");
  const link = (branch: string | null) =>
    send({
      kind: "settings",
      link: { target: { project, note, parent: branch }, connected: true },
    });
  const write = () =>
    command(db, {
      commandId: randomUUID(),
      epoch: knowledgeHead(db).epoch,
      baseRevision: 0,
      payload: {
        op: "apply",
        actions: [
          { kind: "create", id: parent, title: "Topic" },
          { kind: "create", id: note, title: "Finding", parent },
        ],
      },
    });
  assert.throws(() => link(parent), /笔记/);
  assert.throws(
    () =>
      transaction(db, () => {
        write();
        link(parent);
        throw Error("rollback");
      }),
    /rollback/,
  );
  assert.equal(knowledgeHead(db).revision, 0);
  assert.deepEqual(settings(db).projectLinks, []);
  write();
  assert.throws(() => link(null), /归属/);
  link(parent);
  assert.deepEqual(settings(db).projectLinks, [{ project, note, parent }]);
  assert.equal(
    db
      .prepare(
        "SELECT json_type(value,'$.projectLinks') AS kind FROM workspace_settings",
      )
      .get()?.kind,
    null,
  );
});

test("Combine independent files, restore a single snapshot and rebuild the public projection", async (t) => {
  const tmp = await temporary();
  t.after(tmp.dispose);
  const run = (...args: string[]) =>
    execFileSync(process.execPath, ["server/maintenance.ts", ...args], {
      encoding: "utf8",
      env: {
        WORKSPACE_HOME: tmp.directory,
        KNOWLEDGE_PUBLIC_DIR: join(tmp.directory, "Public"),
      },
      stdio: "pipe",
    }).trim();
  const a = join(tmp.directory, "planner.sqlite"),
    b = join(tmp.directory, "knowledge.sqlite");
  const planner = openDatabase(a);
  const project = scenario(planner).create("Project");
  const note = randomUUID();
  const target = { project, note, parent: null };
  planner.exec("DROP TABLE project_links; PRAGMA user_version=7");
  planner
    .prepare(
      "UPDATE workspace_settings SET value=json_set(value,'$.projectLinks',json(?))",
    )
    .run(JSON.stringify([target]));
  const planning = plannerHead(planner);
  planner.close();
  const knowledge = openStore(b, ":memory:");
  const epoch = knowledgeHead(knowledge).epoch;
  command(knowledge, {
    commandId: randomUUID(),
    epoch,
    baseRevision: 0,
    payload: {
      op: "apply",
      actions: [{ kind: "create", id: note, title: "Private" }],
    },
  });
  knowledge.exec(
    "ALTER TABLE knowledge_meta DROP COLUMN schema_version; ALTER TABLE knowledge_meta RENAME TO meta; PRAGMA user_version=1",
  );
  knowledge.close();
  const live = run("combine", a, b);
  const published = join(tmp.directory, "Public", "published.sqlite");
  const db = openStore(live, published);
  assert.deepEqual(plannerHead(db), planning);
  assert.equal(knowledgeHead(db).epoch, epoch);
  assert.deepEqual(settings(db).projectLinks, [target]);
  const article = randomUUID(),
    asset = randomUUID(),
    privateAsset = randomUUID();
  const write = (store: typeof db, payload: unknown) =>
    command(store, {
      commandId: randomUUID(),
      epoch: knowledgeHead(store).epoch,
      baseRevision: knowledgeHead(store).revision,
      payload,
    });
  const blob = db.prepare("INSERT INTO blobs VALUES(?,?,?,?)");
  blob.run(asset, "sample.pdf", "application/pdf", Buffer.from("%PDF-1.4"));
  blob.run(privateAsset, "private.txt", "text/plain", Buffer.from("Secret"));
  write(db, {
    op: "apply",
    actions: [
      { kind: "create", id: article, title: "Public", body: "Published body" },
      { kind: "attachment.add", id: article, asset },
      { kind: "attachment.add", id: note, asset: privateAsset },
    ],
  });
  write(db, {
    op: "publish",
    publication: {
      kind: "article",
      id: article,
      title: "Public",
      members: [{ id: article, assets: [asset] }],
    },
  });
  write(db, {
    op: "submit",
    batch: randomUUID(),
    actions: [{ kind: "title", id: article, value: "Pending title" }],
  });
  db.prepare("INSERT INTO documents VALUES(?,?,?)").run(
    "MEMORY.md",
    "Preferences",
    randomUUID(),
  );
  db.close();
  const snapshot = run("backup");
  const changed = openStore(live, published);
  write(changed, { op: "withdraw", id: article });
  assert.equal(
    changed.prepare("SELECT count(*) AS n FROM public.articles").get()?.n,
    0,
  );
  assert.equal(
    changed.prepare("SELECT count(*) AS n FROM public.assets").get()?.n,
    0,
  );
  changed.exec(
    "DELETE FROM project_links; DELETE FROM notes; DELETE FROM blobs; DELETE FROM documents; DELETE FROM changes",
  );
  changed.close();
  run("restore", snapshot);
  const restored = openDatabase(live, true);
  assert.notEqual(plannerHead(restored).epoch, planning.epoch);
  assert.notEqual(knowledgeHead(restored).epoch, epoch);
  assert.deepEqual(settings(restored).projectLinks, [target]);
  assert.equal(
    restored.prepare("SELECT id FROM notes WHERE id=?").get(note)?.id,
    note,
  );
  assert.equal(
    restored.prepare("SELECT name FROM blobs WHERE id=?").get(privateAsset)
      ?.name,
    "private.txt",
  );
  assert.equal(context(restored, article, true).note.title, "Pending title");
  assert.equal(
    restored.prepare("SELECT body FROM documents").get()?.body,
    "Preferences",
  );
  restored.close();
  const reader = openDatabase(published, true);
  const articles = reader.prepare("SELECT id,data FROM articles").all();
  assert.deepEqual(
    articles.map((row) => row.id),
    [article],
  );
  const content = JSON.parse(String(articles[0].data));
  assert.equal(content.title, "Public");
  assert.equal(content.body, "Published body\n");
  assert.deepEqual(content.assets, [asset]);
  const assets = reader.prepare("SELECT id,name,type,bytes FROM assets").all();
  assert.deepEqual(
    assets.map((row) => row.id),
    [asset],
  );
  assert.equal(assets[0].name, "sample.pdf");
  assert.equal(assets[0].type, "application/pdf");
  assert.equal(
    Buffer.from(assets[0].bytes as Uint8Array).toString(),
    "%PDF-1.4",
  );
  assert.throws(() => reader.prepare("SELECT * FROM blobs"), /no such table/);
  assert.throws(() => reader.prepare("SELECT * FROM notes"), /no such table/);
  reader.close();
});

test("Opening a legacy single-module database retains existing IDs and epochs", async (t) => {
  const tmp = await temporary();
  t.after(tmp.dispose);
  for (const first of ["planner", "knowledge"]) {
    const dir = join(tmp.directory, first);
    await mkdir(dir);
    const path = join(dir, "workspace.sqlite");
    const db =
      first === "planner" ? openDatabase(path) : openStore(path, ":memory:");
    const epoch =
      first === "planner"
        ? scenario(db).create("Existing")
        : knowledgeHead(db).epoch;
    db.close();
    const combined = openStore(path, ":memory:");
    scenario(combined);
    if (first === "planner")
      assert.equal(combined.prepare("SELECT id FROM items").get()?.id, epoch);
    else assert.equal(knowledgeHead(combined).epoch, epoch);
    combined.close();
  }
});

test("Project links retain distinct Knowledge parents, survive theme changes and support undo", () => {
  const db = openStore(":memory:", ":memory:");
  const { create, send } = scenario(db);
  const project = create("Research");
  const target = { project, note: randomUUID(), parent: null };
  const clone = { ...target, parent: randomUUID() };
  command(db, {
    commandId: randomUUID(),
    epoch: knowledgeHead(db).epoch,
    baseRevision: 0,
    payload: {
      op: "apply",
      actions: [
        { kind: "create", id: clone.parent, title: "Parent" },
        { kind: "create", id: target.note, title: "Linked" },
        { kind: "branch.add", id: target.note, parent: clone.parent },
      ],
    },
  });
  for (const t of [target, clone])
    send({ kind: "settings", link: { target: t, connected: true } });
  send({ kind: "settings", theme: "dark" });
  assert.deepEqual(settings(db).projectLinks, [target, clone]);
  const change = send({ kind: "settings", link: { target, connected: false } });
  assert.deepEqual(settings(db).projectLinks, [clone]);
  send({ kind: "undo", targetId: change.undoId! });
  assert.deepEqual(settings(db).projectLinks, [target, clone]);
  db.close();
});

test("Workspace search and review share record visibility without changing the source history", (t) => {
  const db = openStore(":memory:", ":memory:");
  t.after(() => db.close());
  const { send } = scenario(db);
  const current = randomUUID(),
    archived = randomUUID();
  for (const id of [current, archived])
    send({
      kind: "recordCreate",
      id,
      body: "会议纪要",
      occurredOn: "2026-12-01",
    });
  send({
    kind: "recordUpdate",
    id: archived,
    fields: { archived: true },
    base: { archived: false },
  });
  const range = { from: "2026-12-01", to: "2026-12-01" };
  function check(...ids: string[]) {
    assert.deepEqual(
      new Set(search(db, "会议").map((row) => row.id)),
      new Set(ids),
    );
    assert.deepEqual(
      new Set(
        review(db, 7, { ...range, visibleOnly: true }).records.rows.map(
          (row) => row.id,
        ),
      ),
      new Set(ids),
    );
  }
  check(current);
  send({ kind: "settings", showArchived: true });
  check(current, archived);
  send({ kind: "settings", showRecords: false });
  check(archived);
  send({ kind: "settings", showArchived: false });
  check();
  assert.equal(review(db, 7, range).records.total, 2);
});
