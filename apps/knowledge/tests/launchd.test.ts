import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

test(
  "All Knowledge jobs preserve the configured current and Node paths",
  {
    skip: process.platform !== "darwin",
  },
  async (t) => {
    const out = await mkdtemp(join(tmpdir(), "knowledge-launchd-"));
    t.after(() => rm(out, { recursive: true, force: true }));
    const current = join(out, "Knowledge Releases", "current");
    const node = join(out, "bin", "node");
    execFileSync(process.execPath, [
      "deploy/macos/launchd.mjs",
      "--current",
      current,
      "--node",
      node,
      "--config",
      join(out, "config.yaml"),
      "--private-user",
      "_owner",
      "--reader-user",
      "_reader",
      "--public-dir",
      join(out, "public"),
      "--public-origin",
      "https://notes.example.com",
      "--out",
      out,
    ]);
    for (const name of ["app", "reader"]) {
      const file = join(out, "com.personal-knowledge." + name + ".plist");
      const job = JSON.parse(
        execFileSync("plutil", ["-convert", "json", "-o", "-", file], {
          encoding: "utf8",
        }),
      );
      const app = join(current, "apps", "knowledge");
      assert.equal(job.WorkingDirectory, app);
      assert.equal(job.UserName, name === "reader" ? "_reader" : "_owner");
      assert.equal(job.Umask, 0o077);
      assert.deepEqual(job.ProgramArguments.slice(0, 2), [
        node,
        join(app, "server", name === "reader" ? "reader.ts" : "main.ts"),
      ]);
    }
  },
);
