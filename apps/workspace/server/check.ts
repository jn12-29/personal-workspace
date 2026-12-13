import pkg from "../package.json" with { type: "json" };
import { network } from "./network.ts";
const { workspace, planner, knowledge } = network();
console.log("Workspace", pkg.version);
for (const host of new Set([workspace.loopbackAddress, workspace.bind])) {
  const base = "http://" + host + ":";
  for (const [port, path] of [
    [workspace.port, "/"],
    [workspace.port, "/api/agent/describe"],
    [workspace.port, "/knowledge/api/agent/describe"],
    [planner.port, "/api/agent/describe"],
    [knowledge.port, "/api/agent/describe"],
  ] as const) {
    const url = base + port + path;
    const status = await fetch(url, { signal: AbortSignal.timeout(3000) })
      .then((r) => r.status)
      .catch(() => "未运行");
    console.log(url, status);
  }
}
