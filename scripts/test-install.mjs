import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
async function port() {
  const s = createServer().listen(0, "127.0.0.1");
  await once(s, "listening");
  const value = s.address().port;
  await new Promise((r) => s.close(r));
  return value;
}
async function verify(app) {
  const root = await mkdtemp(join(tmpdir(), app + "-install-")),
    services = [];
  const pkg = JSON.parse(await readFile("apps/" + app + "/package.json"));
  const source = join(root, "program"),
    prefix = join(root, "bin-prefix"),
    release = resolve("apps/" + app + "/release");
  const host = "127.0.0.1",
    privatePort = await port(),
    readerPort = await port();
  const base = "http://" + host + ":" + privatePort,
    reader = "http://" + host + ":" + readerPort;
  const env = {
    ...process.env,
    XDG_CONFIG_HOME: join(root, "client"),
    KNOWLEDGE_HOME: join(root, "knowledge"),
    KNOWLEDGE_PUBLIC_PORT: String(readerPort),
  };
  const run = (file, args, cwd = source) =>
    execFileSync(file, args, {
      cwd,
      env,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
  async function start(args, url) {
    const child = spawn(process.execPath, args, {
      cwd: join(source, "apps", app),
      env,
      stdio: ["ignore", "ignore", "pipe"],
    });
    services.push(child);
    let error = "";
    child.stderr.on("data", (b) => (error += b));
    for (let i = 0; i < 120; i++) {
      if (child.exitCode !== null) throw Error(error);
      if (
        await fetch(url)
          .then((r) => r.ok)
          .catch(() => false)
      )
        return;
      await delay(75);
    }
    throw Error(app + " startup timed out: " + error);
  }
  try {
    await mkdir(source);
    run("tar", [
      "-xzf",
      join(release, app + "-service-" + pkg.version + ".tar.gz"),
    ]);
    run("npm", ["ci", "--prefer-offline", "--omit=dev", "-w", "apps/" + app]);
    if (app === "workspace") {
      env.WORKSPACE_HOME = join(root, "workspace");
      env.WORKSPACE_PORT = String(privatePort);
      await start(["server/main.ts"], base);
      assert.match(
        await (await fetch(base)).text(),
        /<title>Workspace<\/title>/,
      );
      for (const module of ["planner", "knowledge"]) {
        const address = base + (module === "knowledge" ? "/knowledge" : "");
        run("npm", [
          "install",
          "-g",
          "--prefix",
          prefix,
          join(source, "apps", module, "release", module + "-cli.tgz"),
        ]);
        const cli = join(prefix, "bin", module);
        run(cli, ["config", "--server", address]);
        assert.ok(JSON.parse(run(cli, ["doctor", "--json"])).serverVersion);
        if (module === "knowledge")
          assert.equal(
            JSON.parse(run(cli, ["capture", "统一安装", "--json"])).notes[0]
              .title,
            "统一安装",
          );
      }
      run("npm", ["run", "agent", "-w", "apps/workspace", "--", "describe"]);
      await start(["server/reader.ts"], reader);
      assert.equal((await fetch(reader + "/api/agent/describe")).status, 404);
      console.log(
        "workspace " +
          pkg.version +
          " · integrated server and both CLIs verified",
      );
      return;
    }
    run("npm", [
      "install",
      "-g",
      "--prefix",
      prefix,
      join(source, "apps", app, "release", app + "-cli.tgz"),
    ]);
    const cli = join(prefix, "bin", app),
      config = join(root, "production.yaml");
    assert.equal(run(cli, ["--version"]).trim(), pkg.version);
    await writeFile(
      config,
      JSON.stringify({
        server: {
          bind: host,
          port: privatePort,
          allowedIps: [host],
          hostnames: ["localhost"],
        },
        storage: {
          dataDir: join(root, "private"),
          backupDir: join(root, "backups"),
        },
      }),
    );
    await start(
      [app === "planner" ? "server/cli.js" : "server/main.ts", "serve", config],
      base,
    );
    run(cli, ["config", "--server", base]);
    assert.equal(
      JSON.parse(run(cli, ["doctor", "--json"])).serverVersion,
      pkg.version,
    );
    assert.ok((await fetch(base + "/install/cli.tgz")).ok);
    if (app === "knowledge") {
      const note = JSON.parse(run(cli, ["capture", "安装验收", "--json"]))
        .notes[0];
      const file = join(root, "publish.json");
      await writeFile(
        file,
        JSON.stringify({
          kind: "article",
          id: note.id,
          title: note.title,
          members: [{ id: note.id }],
        }),
      );
      run(cli, ["publish", "update", "--file", file]);
      await start(["server/reader.ts"], reader);
      assert.equal(
        (await (await fetch(reader + "/read/n/" + note.id)).json()).title,
        note.title,
      );
      assert.equal((await fetch(reader + "/api/agent/describe")).status, 404);
    }
    console.log(
      app +
        " " +
        pkg.version +
        " · standalone service, CLI configuration and HTTP verified",
    );
  } finally {
    for (const s of services.reverse())
      if (s.exitCode === null && !s.signalCode) {
        const done = once(s, "exit");
        s.kill();
        await done;
      }
    await rm(root, { recursive: true, force: true });
  }
}
for (const name of process.argv.slice(2).length
  ? process.argv.slice(2)
  : ["planner", "knowledge", "workspace"])
  await verify(name);
