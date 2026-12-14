// Prepare a disposable production tree as the deploying user. Never run npm as root.
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
const [app, target] = process.argv.slice(2);
if (
  process.getuid?.() === 0 ||
  !target ||
  !["workspace", "planner", "knowledge"].includes(app)
)
  throw Error(
    "Run as a non-root deployer with an application and a new directory",
  );
const root = fileURLToPath(new URL("../", import.meta.url));
const base = resolve(root, "apps", app);
const { version } = JSON.parse(
  readFileSync(resolve(base, "package.json"), "utf8"),
);
const archive = resolve(
  base,
  "release",
  app + "-service-" + version + ".tar.gz",
);
mkdirSync(target, { mode: 0o700 });
execFileSync("/usr/bin/tar", ["-xzf", archive], { cwd: target });
execFileSync(
  "npm",
  [
    "ci",
    "--ignore-scripts",
    "--omit=dev",
    "--no-audit",
    "--no-fund",
    "-w",
    "apps/" + app,
  ],
  { cwd: target },
);
