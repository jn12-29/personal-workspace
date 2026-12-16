import { existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL("../", import.meta.url));
const base = "apps/workspace";
const { version } = JSON.parse(
  await readFile(join(root, base, "package.json"), "utf8"),
);
const output = resolve(
  root,
  base,
  "release",
  "workspace-service-" + version + ".tar.gz",
);
const entries = [
  "package.json",
  "package-lock.json",
  "LICENSE",
  "packages",
  base + "/server",

  base + "/docs",
  base + "/package.json",
];
for (const module of ["apps/knowledge", "apps/planner"]) {
  for (const dir of ["package.json", "server", "shared", "agent-workspace"])
    entries.push(module + "/" + dir);
}
const source = execFileSync("git", ["ls-files", "-z", "--", ...entries], {
  cwd: root,
})
  .toString()
  .split("\0")
  .filter((name) => name && existsSync(join(root, name)));
if (!source.includes(base + "/server/main.ts"))
  throw Error("Package from a tracked Workspace checkout");
execFileSync(
  "tar",
  [
    "-czf",
    output,
    ...source,
    "apps/knowledge/dist",
    "apps/knowledge/reader-dist",
    base + "/dist",
    base + "/release/workspace-cli.tgz",
    base + "/release/SHA256SUMS",
  ],
  { cwd: root, env: { ...process.env, COPYFILE_DISABLE: "1" } },
);
console.log(output);
