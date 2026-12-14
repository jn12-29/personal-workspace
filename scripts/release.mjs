import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  symlinkSync,
  unlinkSync,
} from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const versionPattern = /^(\d+\.\d+\.\d+)(?:\.previous)?$/;
const readPackage = (root, app) =>
  JSON.parse(readFileSync(join(root, "apps", app, "package.json"), "utf8"));

function point(link, target) {
  const temp = mkdtempSync(join(dirname(link), ".link-"));
  try {
    symlinkSync(target, join(temp, "target"));
    renameSync(join(temp, "target"), link);
  } finally {
    rmSync(temp, { recursive: true });
  }
}

export function release(action, app, directory, repo) {
  if (!["planner", "knowledge", "workspace"].includes(app))
    throw Error("Unknown application");
  if (process.getuid?.() === 0)
    throw Error("Run release preparation without root privileges");
  const root = realpathSync(directory);
  const current = join(root, "current");
  const previous = join(root, "previous");
  const pending = join(root, "pending");
  const active = realpathSync(current);
  const releases = dirname(active);
  const prefix = app === "knowledge" ? "knowledge-" : "workspace-";
  const pkg = readPackage(repo, app);
  const archives = join(repo, "apps", app, "release");
  const archivePrefix = app + "-service-";

  function versionOf(path) {
    const name = basename(path);
    if (dirname(path) !== releases || !name.startsWith(prefix)) return;
    const version = versionPattern.exec(name.slice(prefix.length))?.[1];
    if (!version || !existsSync(join(path, "apps", app, "package.json")))
      return;
    const installed = readPackage(path, app);
    if (installed.name === pkg.name && installed.version === version)
      return version;
  }
  const version = versionOf(active);
  if (!version) throw Error("Unexpected current release: " + active);
  if (action === "switch") {
    if (!/^\d+\.\d+\.\d+$/.test(pkg.version)) throw Error("Invalid version");
    const target = join(releases, prefix + pkg.version);
    if (existsSync(target)) throw Error("Release already exists: " + target);
    const archive = join(archives, archivePrefix + pkg.version + ".tar.gz");
    symlinkSync(active, pending);
    try {
      mkdirSync(target);
      try {
        const run = (cmd, args) =>
          execFileSync(cmd, args, { cwd: target, stdio: "inherit" });
        run("tar", ["-xzf", archive]);
        if (versionOf(target) !== pkg.version)
          throw Error("Unexpected service package");
        run("npm", [
          "ci",
          "--ignore-scripts",
          "--omit=dev",
          "-w",
          "apps/" + app,
        ]);
        point(current, target);
      } catch (error) {
        rmSync(target, { recursive: true });
        throw error;
      }
    } catch (error) {
      unlinkSync(pending);
      throw error;
    }
    console.log("已切换到", target, "。重启并验收后执行 accept。");
    return;
  }
  const old = realpathSync(pending);
  if (!versionOf(old)) throw Error("Unexpected pending release: " + old);
  if (action === "revert") {
    point(current, old);
    unlinkSync(pending);
    console.log(
      "已恢复服务链接，请核对数据、CLI 并重启服务。保留候选目录",
      active,
    );
    return;
  }
  if (old === active) throw Error("Switch has not completed");
  const obsolete = [];
  for (const entry of readdirSync(releases, { withFileTypes: true })) {
    const path = join(releases, entry.name);
    if (
      entry.isDirectory() &&
      path !== active &&
      path !== old &&
      versionOf(path)
    )
      obsolete.push(path);
  }
  for (const entry of readdirSync(archives, { withFileTypes: true })) {
    const name = entry.name;
    if (
      entry.isFile() &&
      name.startsWith(archivePrefix) &&
      /^\d+\.\d+\.\d+\.tar\.gz$/.test(name.slice(archivePrefix.length)) &&
      name !== archivePrefix + version + ".tar.gz"
    )
      obsolete.push(join(archives, name));
  }
  console.log("current", active, "\nprevious", old);
  for (const path of obsolete)
    console.log(action === "accept" ? "清理" : "待清理", path);
  if (action === "accept") {
    point(previous, old);
    for (const path of obsolete) rmSync(path, { recursive: true });
    unlinkSync(pending);
  }
}

if (import.meta.main) {
  const [action, app, directory, ...extra] = process.argv.slice(2);
  if (
    !["switch", "preview", "accept", "revert"].includes(action) ||
    !directory ||
    extra.length
  ) {
    console.log(
      "npm run release -- <switch|preview|accept|revert> <planner|knowledge|workspace> <服务根目录>",
    );
    if (action !== "--help") process.exitCode = 1;
  } else {
    release(
      action,
      app,
      resolve(directory),
      fileURLToPath(new URL("../", import.meta.url)),
    );
  }
}
