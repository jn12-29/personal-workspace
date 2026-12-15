import { homedir } from "node:os";
import { join, resolve, relative, isAbsolute } from "node:path";
import { fileURLToPath } from "node:url";
import { productionConfig } from "../../../packages/runtime/config.js";
export const appDir = fileURLToPath(new URL("../", import.meta.url));
const checkout = resolve(appDir, "../..");
export const home = resolve(
  process.env.KNOWLEDGE_HOME ??
    join(homedir(), "Library/Application Support/Personal Knowledge"),
);
const dev = process.env.KNOWLEDGE_ENV === "development";
export const publicDir = resolve(
  process.env.KNOWLEDGE_PUBLIC_DIR ??
    join(
      process.env.WORKSPACE_HOME ?? home,
      dev ? "Development Public" : "Public",
    ),
);
export const publicFile = join(publicDir, "published.sqlite");
export const publicPort = Number(
  process.env.KNOWLEDGE_PUBLIC_PORT ?? (dev ? 5186 : 5184),
);
export const publicOrigin = new URL(
  process.env.KNOWLEDGE_PUBLIC_ORIGIN ?? "http://127.0.0.1:" + publicPort,
).origin;
export function config(path?: string) {
  const load = productionConfig({
    projectDir: checkout,
    appDataDir: home,
    devDataDir: join(home, "Development"),
    service: "knowledge",
  });
  const c = dev
    ? {
        loopbackAddress: "127.0.0.1",
        bind: "127.0.0.1",
        port: 5185,
        allowedIps: ["127.0.0.1"],
        hostnames: ["localhost"],
        dataDir: join(home, "Development"),
        backupDir: join(home, "Development Backups"),
        tls: undefined,
        loopback: false,
        loopbackProxyOrigins: undefined,
      }
    : load(path);
  function inside(a: string, b: string) {
    const rel = relative(a, b);
    return !rel || (rel !== ".." && !rel.startsWith("../") && !isAbsolute(rel));
  }
  for (const dir of [checkout, c.dataDir, c.backupDir])
    if (inside(dir, publicDir) || inside(publicDir, dir))
      throw Error(
        "Keep the publication directory separate from private storage and source",
      );
  return c;
}
