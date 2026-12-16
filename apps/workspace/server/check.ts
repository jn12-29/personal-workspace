import { spawnSync } from "node:child_process";
import pkg from "../package.json" with { type: "json" };
import { listenAddresses } from "../../../packages/runtime/config.js";
import { network } from "./network.ts";
const workspace = network();
console.log("Workspace 源码", pkg.version);
const cli = spawnSync("workspace", ["--version"], { encoding: "utf8" });
console.log("已安装 Workspace CLI", cli.stdout?.trim() || "未发现");
for (const host of listenAddresses(workspace)) {
  const origin = "http://" + host + ":" + workspace.port;
  const url = origin + "/api/agent/describe";
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(3000) });
    if (!response.ok) {
      console.log(url, response.status);
      continue;
    }
    const { product, version, mode, modules } = await response.json();
    console.log(
      url,
      product === "Personal Workspace"
        ? [product, version, mode, Object.keys(modules).join(", ")].join(" ")
        : "旧版服务标识 " + product + " " + version + " · " + mode,
    );
  } catch {
    console.log(url, "无法读取服务信息");
    continue;
  }
  try {
    const result = await fetch(origin + "/api/backup", {
      signal: AbortSignal.timeout(3000),
    });
    if (!result.ok) throw Error(result.statusText);
    const { lastSuccess, lastError } = await result.json();
    console.log("服务最近备份", lastSuccess ?? "暂无成功记录", lastError ?? "");
  } catch {
    console.log("无法读取服务备份状态");
  }
}
