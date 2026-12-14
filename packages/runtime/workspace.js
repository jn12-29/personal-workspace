import { homedir } from "node:os";
import { join, resolve } from "node:path";

export const databaseFile = "workspace.sqlite";
export const workspaceHome = resolve(
  process.env.WORKSPACE_HOME ??
    join(homedir(), "Library/Application Support/Personal Workspace"),
);
export const workspaceStorage = {
  dataDir: join(workspaceHome, "Data"),
  backupDir: process.env.WORKSPACE_BACKUPS ?? join(workspaceHome, "Backups"),
  statusFile: process.env.WORKSPACE_BACKUP_STATUS,
  requestFile: process.env.WORKSPACE_BACKUP_REQUEST,
};
