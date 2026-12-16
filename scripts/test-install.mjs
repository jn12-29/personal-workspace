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
async function verify() {
  const app = "workspace";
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
    WORKSPACE_HOME: join(root, "workspace"),
    WORKSPACE_PORT: String(privatePort),
    KNOWLEDGE_PUBLIC_DIR: join(root, "published"),
    WORKSPACE_BACKUPS: join(root, "backups"),
    KNOWLEDGE_PUBLIC_PORT: String(readerPort),
  };
  delete env.WORKSPACE_NETWORK;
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
    await start(["server/main.ts"], base);
    assert.match(await (await fetch(base)).text(), /<title>Workspace<\/title>/);
    const archive = join(root, "workspace-cli.tgz");
    await writeFile(
      archive,
      Buffer.from(await (await fetch(base + "/install/cli.tgz")).arrayBuffer()),
    );
    run("npm", ["install", "-g", "--prefix", prefix, archive]);
    const cli = join(prefix, "bin", "workspace");
    assert.equal(run(cli, ["--version"]).trim(), pkg.version);
    run(cli, ["config", "--server", base]);
    const doctor = JSON.parse(run(cli, ["doctor", "--json"]));
    assert.equal(doctor.serverVersion, pkg.version);
    assert.deepEqual(Object.keys(doctor.modules), ["planner", "knowledge"]);
    assert.ok((await fetch(base + "/install/agent-guide")).ok);
    run(cli, ["planner", "item", "add", "安装测试"]);
    assert.equal(
      JSON.parse(run(cli, ["planner", "list"])).items[0].title,
      "安装测试",
    );
    const note = JSON.parse(
      run(cli, ["knowledge", "capture", "安装验收", "--json"]),
    ).notes[0];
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
    run(cli, ["knowledge", "publish", "update", "--file", file]);
    await start(["server/reader.ts"], reader);
    assert.equal(
      (await (await fetch(reader + "/read/n/" + note.id)).json()).title,
      note.title,
    );
    assert.equal((await fetch(reader + "/api/agent/describe")).status, 404);
    console.log("Workspace", pkg.version, "· service, CLI and reader verified");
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
await verify();
