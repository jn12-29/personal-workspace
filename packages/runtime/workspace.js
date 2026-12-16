import { homedir } from "node:os";
import { join, resolve } from "node:path";

export const databaseFile = "workspace.sqlite";
export const defaultRetention = { daily: 7, weekly: 4, monthly: 12 };
export const workspaceHome = resolve(
  process.env.WORKSPACE_HOME ??
    join(homedir(), "Library/Application Support/Personal Workspace"),
);
export const workspaceStorage = {
  dataDir: join(workspaceHome, "Data"),
  backupDir: process.env.WORKSPACE_BACKUPS ?? join(workspaceHome, "Backups"),
};
export const agentSocketPath = (dataDir) => join(dataDir, ".agent", "ipc");
