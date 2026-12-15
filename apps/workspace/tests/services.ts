import { spawn } from "node:child_process";
import { once } from "node:events";
import { join } from "node:path";
import { mkdir, writeFile } from "node:fs/promises";
import { temporary, freePort, scenario } from "../../planner/tests/helpers.ts";
import { openDatabase } from "../../planner/server/db.ts";
export async function services(loopbackProxyOrigins: string[] = []) {
  const storage = await temporary();
  const port = await freePort();
  await mkdir(join(storage.directory, "Data"));
  const db = openDatabase(join(storage.directory, "Data", "workspace.sqlite"));
  const { create, send } = scenario(db);
  const pid = create("研究计划", { attention: "now" });
  create("阅读论文", { parentId: pid });
  send({
    kind: "recordCreate",
    id: crypto.randomUUID(),
    body: "文献讨论要点",
    links: [{ itemId: pid, role: "related" }],
  });
  db.close();
  const networkFile = join(storage.directory, "network.yaml");
  await writeFile(
    networkFile,
    JSON.stringify({
      bind: "127.0.0.1",
      allowedIps: ["127.0.0.1"],
      port,
      loopbackProxyOrigins,
    }),
  );
  const env = {
    ...process.env,
    WORKSPACE_HOME: storage.directory,
    WORKSPACE_NETWORK: networkFile,
    KNOWLEDGE_HOME: join(storage.directory, "knowledge"),
    KNOWLEDGE_PUBLIC_DIR: join(storage.directory, "published"),
    WORKSPACE_ORIGINS: "",
  };
  const child = spawn(process.execPath, ["server/main.ts"], {
    env,
    stdio: ["ignore", "pipe", "inherit"],
  });
  async function stop() {
    if (child.exitCode === null && !child.signalCode) {
      const done = once(child, "exit");
      child.kill();
      await done;
    }
    await storage.dispose();
  }
  try {
    await Promise.race([
      once(child.stdout, "data"),
      once(child, "exit").then(() => {
        throw Error("Service stopped");
      }),
    ]);
    return { origin: "http://127.0.0.1:" + port, stop, pid };
  } catch (err) {
    await stop();
    throw err;
  }
}
