import { realpathSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { productionConfig } from "../../../packages/runtime/config.js";
const projectDir = realpathSync(fileURLToPath(new URL("../", import.meta.url)));
const appDataDir = join(
  homedir(),
  "Library",
  "Application Support",
  "Personal Planner",
);
const devDataDir = join(appDataDir, "Development");
export const distDir = join(projectDir, "dist");
export { databaseFile } from "../../../packages/runtime/workspace.js";
export const loopbackAddress = "127.0.0.1";
export const agentSocketPath = (dataDir) =>
  process.env.WORKSPACE_AGENT_SOCKET ?? join(dataDir, ".agent", "ipc");
export const productionConfigPath = join(
  appDataDir,
  "Production",
  "production.yaml",
);

export const development = {
  bind: loopbackAddress,
  port: 5174,
  allowedIps: [loopbackAddress],
  hostnames: ["localhost"],
  dataDir: devDataDir,
  backupDir: join(appDataDir, "Development Backups"),
  agentEnabled: true,
};

export const loadProduction = productionConfig({
  projectDir: join(projectDir, "../.."),
  appDataDir,
  devDataDir,
  service: "planner",
});
