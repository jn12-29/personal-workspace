import { spawn } from "node:child_process";
import { once } from "node:events";
import { createInterface } from "node:readline";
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
    occurredOn: "2027-01-26",
    remindOnHome: true,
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
    WORKSPACE_BACKUPS: storage.backupDir,
    WORKSPACE_NETWORK: networkFile,
    KNOWLEDGE_HOME: join(storage.directory, "knowledge"),
    KNOWLEDGE_PUBLIC_DIR: join(storage.directory, "published"),
    WORKSPACE_ORIGINS: "",
  };
  const running: Array<() => Promise<void>> = [];
  async function launch(args: string[]) {
    const child = spawn(process.execPath, args, {
      env: { ...env, WORKSPACE_DEV_HOME: storage.directory },
      stdio: ["ignore", "pipe", "inherit"],
    });
    running.push(async () => {
      if (child.exitCode === null && !child.signalCode) {
        const done = once(child, "exit");
        child.kill();
        await done;
      }
    });
    for await (const line of createInterface({ input: child.stdout })) {
      if (line.startsWith("Workspace http://"))
        return line.slice("Workspace ".length);
    }
    throw Error("Service stopped");
  }
  async function stop() {
    await Promise.all(running.map((close) => close()));
    await storage.dispose();
  }
  try {
    const origin = await launch(["server/main.ts"]);
    const devCopy = () =>
      launch([
        "server/dev.ts",
        "--port",
        String(port),
        "--copy-from",
        join(storage.directory, "Data", "workspace.sqlite"),
      ]);
    return { origin, stop, pid, devCopy, backupDir: storage.backupDir };
  } catch (err) {
    await stop();
    throw err;
  }
}
