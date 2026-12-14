import pkg from "../package.json" with { type: "json" };
import { listenAddresses } from "../../../packages/runtime/config.js";
import { network } from "./network.ts";
import { existsSync, readdirSync } from "node:fs";
import { live, storage } from "./storage.ts";
const workspace = network();
console.log("统一数据库", existsSync(live) ? "已创建" : "未创建");
const snapshots = existsSync(storage.backupDir)
  ? readdirSync(storage.backupDir)
      .filter((n) => n.startsWith("workspace-"))
      .sort()
  : [];
console.log("工作区备份", snapshots.at(-1) ?? "未发现");
console.log("Workspace", pkg.version);
for (const host of listenAddresses(workspace)) {
  const base = "http://" + host + ":";
  for (const [port, path] of [
    [workspace.port, "/"],
    [workspace.port, "/api/agent/describe"],
    [workspace.port, "/knowledge/api/agent/describe"],
  ] as const) {
    const url = base + port + path;
    const status = await fetch(url, { signal: AbortSignal.timeout(3000) })
      .then((r) => r.status)
      .catch(() => "未运行");
    console.log(url, status);
  }
}
