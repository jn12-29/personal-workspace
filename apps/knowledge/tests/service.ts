import { spawn, type ChildProcess } from "node:child_process";
import { mkdtemp, rm, mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createServer } from "node:net";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
export async function freePort() {
  const s = createServer().listen(0, "127.0.0.1");
  await once(s, "listening");
  const port = (s.address() as { port: number }).port;
  await new Promise<void>((r) => s.close(() => r()));
  return port;
}
export async function services() {
  const dir = await mkdtemp(join(tmpdir(), "knowledge-http-")),
    port = await freePort(),
    publicPort = await freePort();
  const env = {
    ...process.env,
    KNOWLEDGE_HOME: dir,
    KNOWLEDGE_PUBLIC_DIR: join(dir, "Public"),
    KNOWLEDGE_PUBLIC_PORT: String(publicPort),
    XDG_CONFIG_HOME: join(dir, "cli"),
  };
  const children: ChildProcess[] = [];
  let log = "";
  const origin = "http://127.0.0.1:" + port,
    reader = "http://127.0.0.1:" + publicPort;
  async function start(args: string[], url: string) {
    const child = spawn(process.execPath, args, {
      env,
      stdio: ["ignore", "pipe", "pipe"],
    });
    children.push(child);
    child.stdout?.on("data", (b) => {
      log += b;
    });
    child.stderr?.on("data", (b) => {
      log += b;
    });
    for (let i = 0; i < 100; i++) {
      if (child.exitCode !== null) throw Error(log);
      if (
        await fetch(url)
          .then((r) => r.ok)
          .catch(() => false)
      )
        return;
      await delay(75);
    }
    throw Error("Timed out starting Knowledge: " + log);
  }
  async function stop() {
    for (const child of children.reverse())
      if (child.exitCode === null && !child.signalCode) {
        const done = once(child, "exit");
        child.kill();
        await done;
      }
    await rm(dir, { recursive: true, force: true });
  }
  try {
    const prod = join(dir, "Production");
    await mkdir(prod);
    await writeFile(
      join(prod, "production.yaml"),
      JSON.stringify({
        server: {
          bind: "127.0.0.1",
          port,
          allowedIps: ["127.0.0.1"],
          hostnames: ["localhost"],
        },
      }),
    );
    await start(["server/main.ts", "serve"], origin + "/api/agent/workspace");
    await start(["server/reader.ts"], reader + "/catalog");
    return { origin, reader, dir, env, stop };
  } catch (e) {
    await stop();
    throw e;
  }
}
