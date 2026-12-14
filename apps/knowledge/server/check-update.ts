import { databaseFile } from "../../../packages/runtime/workspace.js";
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import pkg from "../package.json" with { type: "json" };
import cli from "../cli/package.json" with { type: "json" };
import lock from "../../../package-lock.json" with { type: "json" };
import { config, publicFile, publicPort } from "./config.ts";
if (
  pkg.version !== cli.version ||
  lock.packages["apps/knowledge"].version !== pkg.version
)
  throw Error("Application, CLI and lockfile versions differ");
console.log("Knowledge 应用、CLI 和锁文件版本", pkg.version);
function read(command: string, args: string[]) {
  try {
    return execFileSync(command, args, {
      stdio: ["ignore", "pipe", "ignore"],
      encoding: "utf8",
      timeout: 5000,
    }).trim();
  } catch {
    return undefined;
  }
}
console.log(
  "本机 CLI",
  read("knowledge", ["--version"]) ?? "未安装到当前 PATH",
);
const tag = "knowledge-v" + pkg.version;
console.log("发行标签", read("git", ["tag", "-l", tag]) || "未创建 " + tag);
const remote = read("git", ["remote", "get-url", "origin"]);
console.log("Git 远端", remote ?? "未配置");
if (remote) {
  console.log(
    "Release",
    read("gh", ["release", "view", tag, "--json", "url"]) ?? "未确认",
  );
  console.log(
    "Verify",
    read("gh", [
      "run",
      "list",
      "--workflow",
      "ci.yml",
      "--commit",
      read("git", ["rev-parse", "HEAD"]) ?? "HEAD",
      "--limit",
      "1",
      "--json",
      "status,conclusion",
    ]) ?? "未确认",
  );
}
function standalone() {
  try {
    return config();
  } catch (error) {
    console.warn(
      "Knowledge 独立部署配置不可用",
      error instanceof Error ? error.message : "",
    );
  }
}
const c = standalone();
if (c) {
  console.log(
    "生产数据库",
    existsSync(join(c.dataDir, databaseFile)) ? "已创建" : "未创建",
  );
  console.log("公开投影", existsSync(publicFile) ? "已创建" : "未创建");
  const snapshots = existsSync(c.backupDir)
    ? readdirSync(c.backupDir)
        .filter((s) => s.endsWith(".sqlite"))
        .sort()
    : [];
  console.log("最近备份", snapshots.at(-1) ?? "未发现");
  for (const [name, url] of [
    [
      "私有服务",
      (c.bind === c.loopbackAddress || c.loopback
        ? "http://" + c.loopbackAddress
        : (c.tls ? "https://" : "http://") + (c.hostnames[0] ?? c.bind)) +
        ":" +
        c.port +
        "/api/agent/describe",
    ],
    ["公开阅读", "http://127.0.0.1:" + publicPort + "/catalog"],
  ]) {
    const status = await fetch(url, { signal: AbortSignal.timeout(2500) })
      .then((r) => (r.ok ? "已连通" : "HTTP " + r.status))
      .catch(() => "未连通");
    console.log(name, status);
  }
}
