import { parseArgs } from "node:util";
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join, isAbsolute } from "node:path";
import { execFileSync } from "node:child_process";
const { values } = parseArgs({
  options: Object.fromEntries(
    [
      "config",
      "private-user",
      "reader-user",
      "public-dir",
      "public-origin",
      "public-port",
      "out",
    ].map((k) => [k, { type: "string" }]),
  ),
});
for (const key of ["config", "public-dir", "out"])
  if (!values[key] || !isAbsolute(values[key]))
    throw Error("Supply an absolute --" + key);
if (
  !values["private-user"] ||
  !values["reader-user"] ||
  values["private-user"] === values["reader-user"]
)
  throw Error("Supply distinct --private-user and --reader-user accounts");
const origin = new URL(values["public-origin"]);
if (origin.protocol !== "https:" || origin.origin !== values["public-origin"])
  throw Error("Specify the exact HTTPS reader origin");
const port = Number(values["public-port"] ?? 5184);
if (!Number.isInteger(port) || port < 1 || port > 65535)
  throw Error("Invalid reader port");
const app = fileURLToPath(new URL("../../", import.meta.url));
mkdirSync(values.out, { recursive: true });
for (const name of ["app", "reader", "backup"]) {
  const label = "com.personal-knowledge." + name,
    reader = name === "reader";
  const job = {
    Label: label,
    UserName: values[reader ? "reader-user" : "private-user"],
    WorkingDirectory: app,
    ProgramArguments: [
      process.execPath,
      join(app, "server", reader ? "reader.ts" : "main.ts"),
      ...(reader ? [] : [name === "app" ? "serve" : "backup", values.config]),
    ],
    EnvironmentVariables: {
      KNOWLEDGE_PUBLIC_DIR: values["public-dir"],
      KNOWLEDGE_PUBLIC_PORT: String(port),
      ...(!reader ? { KNOWLEDGE_PUBLIC_ORIGIN: origin.origin } : {}),
    },
    ...(name === "backup"
      ? { StartCalendarInterval: { Hour: 3, Minute: 15 } }
      : { RunAtLoad: true, KeepAlive: true, ThrottleInterval: 10 }),
  };
  const file = join(values.out, label + ".plist");
  writeFileSync(file, JSON.stringify(job));
  execFileSync("plutil", ["-convert", "xml1", file]);
  execFileSync("plutil", ["-lint", file], { stdio: "inherit" });
}
