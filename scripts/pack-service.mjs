import { existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { mkdir, readFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL("../", import.meta.url));
const app = process.argv[2];
if (!["planner", "knowledge", "workspace"].includes(app))
  throw Error("Specify planner, knowledge or workspace");
const base = "apps/" + app;
const { version } = JSON.parse(
  await readFile(join(root, base, "package.json"), "utf8"),
);
const output = resolve(
  root,
  base,
  "release",
  app + "-service-" + version + ".tar.gz",
);
await mkdir(resolve(root, base, "release"), { recursive: true });
const entries = [
  "package.json",
  "package-lock.json",
  "eslint.config.js",
  "LICENSE",
  "packages",
  "scripts",
  base + "/package.json",
  base + "/tsconfig.json",
  base + "/eslint.config.js",
  base + "/vite.config.js",
  base + "/server",
  base + "/shared",
  base + "/web",
  base + "/docs",
  base + "/config",
  base + "/deploy",
  base + "/cli",
  base + "/design",
  base + "/README.md",
  base + "/AGENTS.md",
  base + "/dist",
  base + "/release/" + app + "-cli.tgz",
  base + "/release/SHA256SUMS",
  base + "/tests",
  base + "/playwright.config.ts",
];
if (app === "knowledge")
  entries.push(base + "/reader-dist", base + "/reader", base + "/public");
else if (app === "planner")
  entries.push(
    ...["LICENSE", "SECURITY.md", "CONTRIBUTING.md", "scripts"].map(
      (x) => base + "/" + x,
    ),
  );
const bundled = [];
if (app === "workspace") {
  for (const module of ["apps/knowledge", "apps/planner"]) {
    for (const dir of [
      "package.json",
      "server",
      "shared",
      "docs/AGENT_GUIDE.md",
      "cli/agent-workspace",
    ])
      entries.push(module + "/" + dir);
    bundled.push(
      module + "/release/" + module.slice(5) + "-cli.tgz",
      module + "/release/SHA256SUMS",
    );
  }
  bundled.push("apps/knowledge/dist", "apps/knowledge/reader-dist");
}
const source = execFileSync("git", ["ls-files", "-z", "--", ...entries], {
  cwd: root,
})
  .toString()
  .split("\0")
  .filter((name) => name && existsSync(join(root, name)));
if (
  !source.includes(
    base + "/server/" + (app === "planner" ? "cli.js" : "main.ts"),
  )
)
  throw Error("Package from a tracked workspace checkout");
execFileSync(
  "tar",
  [
    "-czf",
    output,
    ...source,
    ...bundled,
    base + "/dist",
    ...(app === "knowledge" ? [base + "/reader-dist"] : []),
    ...(app === "workspace"
      ? []
      : [base + "/release/" + app + "-cli.tgz", base + "/release/SHA256SUMS"]),
  ],
  { cwd: root, env: { ...process.env, COPYFILE_DISABLE: "1" } },
);
console.log(output);
