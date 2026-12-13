import { spawn } from "node:child_process";
import { once } from "node:events";
import { join } from "node:path";
import { mkdir, writeFile } from "node:fs/promises";
import { temporary, freePort, scenario } from "../../planner/tests/helpers.ts";
import { openDatabase } from "../../planner/server/db.ts";
export async function services() {
  const storage = await temporary();
  const planner = await freePort(),
    knowledge = await freePort(),
    port = await freePort();
  await mkdir(storage.dataDir);
  const db = openDatabase(join(storage.dataDir, "planner.sqlite"));
  const { create } = scenario(db);
  const pid = create("研究计划", { attention: "now" });
  create("阅读论文", { parentId: pid });
  db.close();
  const paths = [];
  for (const p of [planner, knowledge]) {
    const path = join(storage.directory, p + ".yaml");
    await writeFile(
      path,
      JSON.stringify({
        server: {
          bind: "127.0.0.1",
          port: p,
          allowedIps: ["127.0.0.1"],
          hostnames: [],
        },
        storage:
          p === planner
            ? { dataDir: storage.dataDir, backupDir: storage.backupDir }
            : undefined,
      }),
    );
    paths.push(path);
  }
  const env = {
    ...process.env,
    WORKSPACE_PORT: String(port),
    PLANNER_PORT: String(planner),
    KNOWLEDGE_PORT: String(knowledge),
    KNOWLEDGE_HOME: join(storage.directory, "knowledge"),
    KNOWLEDGE_PUBLIC_DIR: join(storage.directory, "published"),
    WORKSPACE_ORIGIN: "",
  };
  const args = [
    ["../planner/server/cli.js", "serve", paths[0]],
    ["../knowledge/server/main.ts", "serve", paths[1]],
    ["server/main.ts"],
  ];
  const processes = args.map((a) =>
    spawn(process.execPath, a, { env, stdio: ["ignore", "pipe", "inherit"] }),
  );
  async function stop() {
    await Promise.all(
      processes.map(async (p) => {
        if (p.exitCode === null && !p.signalCode) {
          const done = once(p, "exit");
          p.kill();
          await done;
        }
      }),
    );
    await storage.dispose();
  }
  try {
    await Promise.all(
      processes.map(async (p) => {
        await Promise.race([
          once(p.stdout!, "data"),
          once(p, "exit").then(() => {
            throw Error("Service stopped");
          }),
        ]);
      }),
    );
    return { origin: "http://127.0.0.1:" + port, stop, pid };
  } catch (err) {
    await stop();
    throw err;
  }
}
