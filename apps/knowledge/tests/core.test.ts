import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { mkdtemp, mkdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { command } from "../server/commands.ts";
import { openStore, head, allNotes, allChanges } from "../server/storage.ts";
import { context, search } from "../server/queries.ts";
import { restore, snapshot } from "../server/maintenance.ts";
function fixture(t: { after: (fn: () => void) => void }) {
  const db = openStore(":memory:", ":memory:");
  t.after(() => db.close());
  const envelope = (payload: unknown) => ({
    epoch: head(db).epoch,
    baseRevision: head(db).revision,
    commandId: randomUUID(),
    payload,
  });
  const run = (p: unknown, preview = false) =>
    command(db, envelope(p), preview);
  const apply = (...actions: unknown[]) => run({ op: "apply", actions });
  const get = (id: string) => context(db, id, false).note;
  return { db, envelope, run, apply, get };
}
const create = (
  id: string,
  title: string,
  parent: string | null = null,
  body = "",
) => ({ kind: "create", id, title, parent, body });
test("Clones share identity, paths, incoming relations and CJK/English text search", (t) => {
  const { db, apply, get } = fixture(t),
    [a, b, c] = Array.from({ length: 3 }, () => randomUUID());
  apply(
    create(a, "系统"),
    create(b, "索引"),
    create(c, "检索", a, "中文 SQLite 检索"),
    { kind: "branch.add", id: c, parent: b },
    {
      kind: "attributes",
      id: c,
      value: [
        { type: "label", name: "领域", value: "数据库" },
        { type: "relation", name: "实现", target: b },
      ],
    },
    { kind: "body", id: a, value: "[阅读](/n/" + c + ")" },
  );
  assert.deepEqual(context(db, c, false).paths, ["/系统/检索", "/索引/检索"]);
  assert.equal(context(db, c, false).backlinks[0].id, a);
  assert.equal(context(db, b, false).related[0].id, c);
  for (const q of [
    "中文",
    "SQLITE",
    "sqlite 检索",
    "领域",
    "数据库",
    "系统/检索",
  ])
    assert.ok(
      search(db, q, false).some((n) => n.id === c),
      q,
    );
  apply(
    { kind: "title", id: c, value: "数据库检索" },
    { kind: "branch.remove", id: c, parent: a },
  );
  assert.equal(context(db, c, false).backlinks.length, 1);
  assert.throws(
    () => apply({ kind: "branch.move", id: b, from: null, parent: c }),
    /循环/,
  );
  apply({ kind: "trash", id: b });
  assert.deepEqual(context(db, c, false).paths, ["/数据库检索"]);
  apply({ kind: "restore", id: b });
  assert.equal(get(b).deleted, false);
});
test("Rollback, preview, exact retry, stale client, guarded undo and tracked revision restoration", (t) => {
  const { db, envelope, apply, get, run } = fixture(t),
    id = randomUUID();
  const cmd = envelope({
    op: "apply",
    actions: [create(id, "正文", null, "one two")],
  });
  command(db, cmd, true);
  assert.equal(head(db).revision, 0);
  const made = command(db, cmd);
  assert.deepEqual(command(db, cmd), made);
  assert.throws(
    () =>
      command(db, {
        ...cmd,
        payload: { op: "apply", actions: [create(id, "other")] },
      }),
    /命令 ID/,
  );
  assert.throws(
    () => command(db, { ...cmd, commandId: randomUUID() }),
    /已更新/,
  );
  assert.throws(() =>
    apply(
      { kind: "title", id, value: "回滚" },
      { kind: "patch", id, find: "absent", replace: "" },
    ),
  );
  assert.equal(get(id).title, "正文");
  const edit = apply({ kind: "patch", id, find: "two", replace: "three" });
  run({ op: "undo", id: edit.undoId });
  assert.equal(get(id).body, "one two");
  assert.ok(get(id).version > 2);
  assert.throws(() => run({ op: "undo", id: made.undoId }), /后续修改/);
  apply({ kind: "revision", id, version: 2 });
  assert.equal(get(id).body, "one three");
});
test("Cross-batch partial selection, shared edits, dependency closure, rejection, reopen, undo and stale candidates", (t) => {
  const { db, run, apply, get } = fixture(t),
    a = randomUUID(),
    b = randomUUID(),
    c = randomUUID();
  const submit = (...actions: unknown[]) =>
    run({ op: "submit", batch: randomUUID(), actions }).result as string[];
  const [pa, pc] = submit(create(a, "主题"), create(c, "独立"));
  const [pb] = submit(create(b, "候选", a, "内容"));
  const [patch] = submit({
    kind: "patch",
    id: b,
    find: "内容",
    replace: "草案",
  });
  assert.equal(context(db, b, true).note.body, "草案");
  assert.equal(allNotes(db).size, 0);
  run({
    op: "edit",
    id: patch,
    action: { kind: "patch", id: b, find: "内容", replace: "修订" },
  });
  run({ op: "decide", ids: [pa], decision: "reject" });
  assert.equal(allChanges(db).find((x) => x.id === pb)?.status, "rejected");
  run({ op: "decide", ids: [patch], decision: "reopen" });
  const result = run({ op: "decide", ids: [patch], decision: "accept" });
  assert.equal(get(b).body, "修订");
  assert.deepEqual(
    get(b).branches.map((x) => x.parent),
    [a],
  );
  assert.equal(allChanges(db).find((x) => x.id === pc)?.status, "pending");
  assert.equal(allNotes(db).has(c), false);
  run({ op: "undo", id: result.undoId });
  assert.equal(allNotes(db).size, 0);
  assert.equal(context(db, b, true).note.body, "修订");
  run({ op: "decide", ids: [patch], decision: "accept" });
  const [stale] = submit({ kind: "title", id: b, value: "建议" });
  apply({ kind: "title", id: b, value: "手动编辑" });
  assert.throws(
    () => run({ op: "decide", ids: [stale], decision: "accept" }),
    /基线/,
  );
  run({
    op: "edit",
    id: stale,
    action: { kind: "title", id: b, value: "合并" },
  });
  run({ op: "decide", ids: [stale], decision: "accept" });
  assert.equal(get(b).title, "合并");
});
test("Publication projects explicit members, file bytes and frozen versions atomically and withdraws dependent links", (t) => {
  const { db, run, apply } = fixture(t),
    a = randomUUID(),
    b = randomUUID(),
    asset = randomUUID(),
    secret = randomUUID(),
    topic = randomUUID();
  for (const fid of [asset, secret])
    db.prepare("INSERT INTO blobs VALUES(?,?,?,?)").run(
      fid,
      "file",
      "application/pdf",
      Buffer.from("file"),
    );
  const body =
    "公开正文 [敏感标题](/n/" +
    b +
    ") ![图](/a/" +
    asset +
    ") [附件](/a/" +
    secret +
    ")";
  apply(
    create(a, "公开篇", null, body),
    create(b, "私有篇", a),
    { kind: "attachment.add", id: a, asset },
    { kind: "attachment.add", id: a, asset: secret },
  );
  const publication = {
    kind: "article",
    id: a,
    title: "公开篇",
    members: [{ id: a, assets: [asset] }],
  };
  const pub = (p: unknown, preview = false) =>
    run({ op: "publish", publication: p }, preview);
  const article = () =>
    String(
      db.prepare("SELECT data FROM public.articles WHERE id=?").get(a)?.data,
    );
  assert.equal(pub(publication, true).result.articles[0].warnings.length, 2);
  assert.equal(article(), "undefined");
  pub(publication);
  assert.ok(
    !article().includes(b) &&
      !article().includes(secret) &&
      !article().includes("敏感标题"),
  );
  assert.ok(article().includes(asset));
  apply({ kind: "body", id: a, value: "新的私有编辑" });
  assert.ok(!article().includes("新的私有编辑"));
  assert.equal(
    db.prepare("SELECT count(*) AS n FROM public.assets").get()?.n,
    1,
  );
  pub({
    id: topic,
    kind: "topic",
    title: "专题",
    members: [{ id: a }, { id: b, parent: a }],
  });
  assert.ok(article().includes("新的私有编辑"));
  assert.match(
    String(db.prepare("SELECT data FROM public.topics").get()?.data),
    /私有篇/,
  );
  run({ op: "withdraw", id: topic });
  assert.ok(!article().includes("新的私有编辑"));
  assert.equal(
    db.prepare("SELECT 1 FROM public.articles WHERE id=?").get(b),
    undefined,
  );
  pub(publication);
  assert.ok(article().includes("新的私有编辑"));
  run({ op: "withdraw", id: a });
  assert.equal(db.prepare("SELECT 1 FROM public.assets").get(), undefined);
});
test("Online SQLite backup restores note, attachment bytes, agent document, pending state and public snapshot", async () => {
  const dir = await mkdtemp(join(tmpdir(), "knowledge-restore-"));
  try {
    const cfg = {
      dataDir: join(dir, "private"),
      backupDir: join(dir, "backup"),
    };
    await mkdir(cfg.dataDir);
    const file = join(cfg.dataDir, "knowledge.sqlite"),
      pub = join(dir, "published.sqlite");
    const db = openStore(file, pub);
    const run = (payload: unknown) =>
      command(db, {
        epoch: head(db).epoch,
        baseRevision: head(db).revision,
        commandId: randomUUID(),
        payload,
      });
    const id = randomUUID(),
      asset = randomUUID();
    db.prepare("INSERT INTO blobs VALUES(?,?,?,?)").run(
      asset,
      "样本.pdf",
      "application/pdf",
      Buffer.from("%PDF-1.4"),
    );
    run({
      op: "apply",
      actions: [create(id, "备份正文"), { kind: "attachment.add", id, asset }],
    });
    run({
      op: "submit",
      batch: randomUUID(),
      actions: [{ kind: "title", id, value: "待审标题" }],
    });
    run({
      op: "publish",
      publication: {
        kind: "article",
        id,
        title: "备份正文",
        members: [{ id, assets: [asset] }],
      },
    });
    db.prepare("INSERT INTO documents VALUES(?,?,?)").run(
      "MEMORY.md",
      "偏好",
      randomUUID(),
    );
    const epoch = head(db).epoch;
    const fileBackup = await snapshot(cfg);
    db.close();
    const dest = { ...cfg, dataDir: join(dir, "restored") };
    const published = join(dir, "restored-public.sqlite");
    await restore(dest, fileBackup, published);
    const restored = openStore(
      join(dest.dataDir, "knowledge.sqlite"),
      published,
    );
    try {
      assert.notEqual(head(restored).epoch, epoch);
      assert.equal(context(restored, id, true).note.title, "待审标题");
      assert.equal(
        restored.prepare("SELECT body FROM documents").get()?.body,
        "偏好",
      );
    } finally {
      restored.close();
    }
    const reader = new DatabaseSync(published, { readOnly: true });
    try {
      assert.equal(
        Buffer.from(
          reader.prepare("SELECT bytes FROM assets").get()!.bytes as Uint8Array,
        ).toString(),
        "%PDF-1.4",
      );
      assert.throws(() => reader.prepare("SELECT * FROM notes"));
      assert.throws(() => reader.exec("DELETE FROM articles"));
    } finally {
      reader.close();
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
test("Editing an earlier batch can reference a later candidate; approval follows dependency order", (t) => {
  const { db, run, get } = fixture(t),
    a = randomUUID(),
    b = randomUUID();
  const submit = (...actions: unknown[]) =>
    run({ op: "submit", batch: randomUUID(), actions }).result as string[];
  const [first] = submit(create(a, "先提议"));
  submit(create(b, "后提议"));
  run({ op: "edit", id: first, action: create(a, "子篇", b) });
  assert.deepEqual(context(db, a, true).paths, ["/后提议/子篇"]);
  run({ op: "decide", ids: [first], decision: "accept" });
  assert.equal(get(a).branches[0].parent, b);
});
test("Server allocation and batch file amendment preserve identity and rollback rejected batches", (t) => {
  const { db, run } = fixture(t),
    batch = randomUUID();
  const submitted = run({
    op: "submit",
    batch,
    actions: [
      { kind: "create", title: "新笔记" },
      { kind: "create", title: "待撤回" },
    ],
  });
  const [first, second] = submitted.changes;
  const update = {
    op: "revise",
    batch,
    edits: [{ id: first.id, action: { ...first.action, title: "改名" } }],
    withdraw: [second.id],
    actions: [{ kind: "create", title: "附录" }],
  };
  assert.throws(() => run({ ...update, withdraw: [randomUUID()] }));
  assert.equal(context(db, first.action.id, true).note.title, "新笔记");
  run(update);
  assert.equal(context(db, first.action.id, true).note.title, "改名");
  assert.equal(
    allChanges(db).find((s) => s.id === second.id)?.status,
    "rejected",
  );
});
