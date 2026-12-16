import pkg from "../../workspace/package.json" with { type: "json" };
import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { join } from "node:path";
import { readFile, writeFile } from "node:fs/promises";
import { services } from "./service.ts";
const exec = promisify(execFile);
test("Workspace CLI and public reader support authentication discovery, uploads, pending batches and public withdrawal", async () => {
  const s = await services();
  try {
    async function cli(...args: string[]) {
      return (
        await exec(
          process.execPath,
          [
            "../workspace/cli/workspace.js",
            ...(["config", "doctor", "describe"].includes(args[0])
              ? []
              : ["knowledge"]),
            ...args,
          ],
          {
            env: s.env,
          },
        )
      ).stdout.trim();
    }
    await cli("config", "--server", s.origin);
    assert.equal(JSON.parse(await cli("doctor")).serverVersion, pkg.version);
    assert.ok(
      JSON.parse(await cli("describe")).modules.knowledge.schemas.operation,
    );
    await cli("agent", "init", join(s.dir, "agent"));
    assert.match(
      await readFile(join(s.dir, "agent", "AGENTS.md"), "utf8"),
      /knowledge overview/,
    );
    const body = join(s.dir, "body.md");
    await writeFile(body, "中英文 SQLite 检索");
    const {
      notes: [n],
    } = JSON.parse(await cli("capture", "工程笔记", "--file", body));
    assert.equal(JSON.parse(await cli("search", "SQLite"))[0].id, n.id);
    const file = join(s.dir, "file.pdf");
    await writeFile(file, "%PDF-1.4 sample");
    const uploaded = JSON.parse(
      await cli(
        "attachment",
        "upload",
        n.id,
        "--file",
        file,
        "--type",
        "application/pdf",
      ),
    );
    const asset = uploaded.notes[0].attachments[0];
    const out = join(s.dir, "copy.pdf");
    await cli("attachment", "download", asset, "--out", out);
    assert.deepEqual(await readFile(out), await readFile(file));
    const draft = JSON.parse(await cli("capture", "候选", "--pending"));
    const child = draft.changes[0].action.id;
    const input = join(s.dir, "input.json");
    await writeFile(
      input,
      JSON.stringify({
        actions: [{ kind: "branch.move", id: child, from: null, parent: n.id }],
      }),
    );
    const proposed = JSON.parse(await cli("changes", "load", "--file", input));
    await cli("changes", "accept", proposed.result[0]);
    assert.equal(
      JSON.parse(await cli("context", child)).note.branches[0].parent,
      n.id,
    );
    assert.equal(
      (await fetch(s.origin + "/api/agent/knowledge/apply", { method: "POST" }))
        .status,
      403,
    );
    assert.equal(
      (await fetch(s.reader + "/api/agent/knowledge/workspace")).status,
      404,
    );
    assert.equal((await fetch(s.reader + "/a/" + asset)).status, 404);
    await writeFile(
      input,
      JSON.stringify({
        kind: "article",
        id: n.id,
        title: n.title,
        members: [{ id: n.id, assets: [asset] }],
      }),
    );
    await cli("publish", "preview", "--file", input);
    assert.equal((await fetch(s.reader + "/n/" + n.id)).status, 404);
    await cli("publish", "update", "--file", input);
    assert.equal(
      await (await fetch(s.reader + "/a/" + asset)).text(),
      "%PDF-1.4 sample",
    );
    await cli("note", "title", n.id, "私有新标题");
    const article = await fetch(s.reader + "/read/n/" + n.id);
    assert.match(article.headers.get("cache-control")!, /no-store/);
    assert.equal((await article.json()).title, "工程笔记");
    await cli("publish", "withdraw", n.id);
    assert.equal((await fetch(s.reader + "/a/" + asset)).status, 404);
    assert.equal((await fetch(s.reader + "/read/n/" + n.id)).status, 404);
    const context = JSON.parse(await cli("context", n.id));
    const envelope = {
      epoch: context.epoch,
      baseRevision: context.revision,
      commandId: randomUUID(),
      payload: {
        op: "apply",
        actions: [{ kind: "title", id: n.id, value: "更新" }],
      },
    };
    const post = () =>
      fetch(s.origin + "/api/agent/knowledge/apply", {
        method: "POST",
        headers: { Origin: s.origin, "Content-Type": "application/json" },
        body: JSON.stringify(envelope),
      });
    const [one, two] = await Promise.all([post(), post()]);
    assert.deepEqual(await one.json(), await two.json());
  } finally {
    await s.stop();
  }
});
