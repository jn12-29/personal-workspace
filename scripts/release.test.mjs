import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { release } from "./release.mjs";

function fixture(t, app) {
  const base = realpathSync(mkdtempSync(join(tmpdir(), "release test-")));
  t.after(() => rmSync(base, { recursive: true }));
  const repo = join(base, "repo");
  const root = join(base, app);
  const shared = app === "knowledge";
  const dir = shared ? base : join(root, "Releases");
  const path = (version) =>
    join(dir, (shared ? "knowledge-" : "workspace-") + version);
  const archives = join(repo, "apps", app, "release");
  const archive = (version) =>
    join(archives, app + "-service-" + version + ".tar.gz");
  const manifest = (folder, version) => {
    const location = join(folder, "apps", app);
    mkdirSync(location, { recursive: true });
    writeFileSync(
      join(location, "package.json"),
      JSON.stringify({ name: app, version }),
    );
  };
  mkdirSync(root);
  mkdirSync(archives, { recursive: true });
  manifest(repo, "2.0.0");
  writeFileSync(
    join(repo, "package.json"),
    JSON.stringify({ name: "fixture", workspaces: ["apps/*"] }),
  );
  execFileSync("npm", ["install", "--package-lock-only", "--offline"], {
    cwd: repo,
  });
  execFileSync(
    "tar",
    [
      "-czf",
      archive("2.0.0"),
      "package.json",
      "package-lock.json",
      "apps/" + app + "/package.json",
    ],
    { cwd: repo },
  );
  writeFileSync(archive("3.0.0"), "old");
  manifest(path("3.0.0"), "3.0.0");
  manifest(path("1.0.0"), "1.0.0");
  symlinkSync(path("1.0.0"), join(root, "current"));
  symlinkSync(path("3.0.0"), join(root, "previous"));
  return {
    root,
    path,
    archive,
    run: (action) => release(action, app, root, repo),
  };
}

test("accept retains the actual prior release even after a downgrade", (t) => {
  const { root, path, archive, run } = fixture(t, "knowledge");
  const other = path("4.0.0");
  mkdirSync(other);
  symlinkSync(other, path("5.0.0"));
  run("switch");
  assert.equal(realpathSync(join(root, "current")), path("2.0.0"));
  run("preview");
  assert.equal(realpathSync(join(root, "previous")), path("3.0.0"));
  assert.ok(existsSync(archive("3.0.0")));
  run("accept");
  assert.equal(realpathSync(join(root, "previous")), path("1.0.0"));
  assert.ok(!existsSync(path("3.0.0")));
  assert.ok(!existsSync(archive("3.0.0")));
  assert.ok(existsSync(archive("2.0.0")));
  assert.ok(existsSync(path("5.0.0")));
  assert.ok(!existsSync(join(root, "pending")));
});

test("revert restores the link without pruning either generation", (t) => {
  const { root, path, run } = fixture(t, "planner");
  run("switch");
  run("revert");
  assert.equal(realpathSync(join(root, "current")), path("1.0.0"));
  assert.equal(realpathSync(join(root, "previous")), path("3.0.0"));
  assert.ok(existsSync(path("2.0.0")));
  assert.throws(() => run("accept"), { code: "ENOENT" });
});

test("failed installation leaves the active deployment unchanged", (t) => {
  const { root, path, archive, run } = fixture(t, "workspace");
  rmSync(archive("2.0.0"));
  assert.throws(() => run("switch"));
  assert.equal(realpathSync(join(root, "current")), path("1.0.0"));
  assert.ok(!existsSync(path("2.0.0")));
  assert.ok(!existsSync(join(root, "pending")));
});
