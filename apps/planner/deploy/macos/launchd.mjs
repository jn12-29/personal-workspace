// Render only. A deployment administrator installs the reviewed plist.
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { isAbsolute, join } from "node:path";
const [user, node, current, config, out] = process.argv.slice(2);
if (
  !/^_[a-z][a-z0-9_]*$/.test(user ?? "") ||
  ![node, current, config, out].every((p) => p && isAbsolute(p))
)
  throw Error(
    "Specify a service account, Node, release, configuration and output paths",
  );
const app = join(current, "apps/planner");
const job = {
  Label: "com.personal-planner.app",
  UserName: user,
  ProgramArguments: [node, join(app, "server/cli.js"), "serve", config],
  WorkingDirectory: app,
  Umask: 0o077,
  RunAtLoad: true,
  KeepAlive: true,
  ThrottleInterval: 10,
};
writeFileSync(out, JSON.stringify(job));
execFileSync("/usr/bin/plutil", ["-convert", "xml1", out]);
