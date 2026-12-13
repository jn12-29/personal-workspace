import pkg from "../package.json" with { type: "json" };
const base = "http://127.0.0.1:" + (process.env.WORKSPACE_PORT ?? 5193);
console.log("Workspace", pkg.version);
for (const path of [
  "/",
  "/api/agent/describe",
  "/knowledge/api/agent/describe",
]) {
  const status = await fetch(base + path)
    .then((r) => r.status)
    .catch(() => "未运行");
  console.log(path, status);
}
