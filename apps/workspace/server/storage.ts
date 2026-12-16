import { fileURLToPath } from "node:url";
import { join, relative, isAbsolute } from "node:path";
import { existsSync, mkdirSync, chmodSync } from "node:fs";

import { openStore } from "../../knowledge/server/storage.ts";
import { backupDatabase } from "../../planner/server/backup.ts";
import {
  migrate,
  openDatabase,
  versionOf,
  schemaVersion,
} from "../../planner/server/db.ts";
import {
  workspaceStorage as storage,
  databaseFile,
} from "../../../packages/runtime/workspace.js";

import { publicDir, publicFile } from "../../knowledge/server/config.ts";
export { storage };
export const live = join(storage.dataDir, databaseFile);
export async function backupBeforeUpgrade() {
  if (!existsSync(live)) return;
  const db = openDatabase(live, true);
  let version;
  try {
    version = versionOf(db);
  } finally {
    db.close();
  }
  if (version < schemaVersion) await backupDatabase(storage, "pre-migration");
}
export function openWorkspace() {
  const checkout = fileURLToPath(new URL("../../../", import.meta.url));
  for (const dir of [storage.dataDir, storage.backupDir, checkout]) {
    for (const path of [relative(dir, publicDir), relative(publicDir, dir)])
      if (!isAbsolute(path) && path !== ".." && !path.startsWith("../"))
        throw Error("Separate public and private storage");
  }
  mkdirSync(publicDir, { recursive: true, mode: 0o750 });
  const db = openStore(live, publicFile);
  try {
    chmodSync(publicFile, 0o640);
    migrate(db);
    return db;
  } catch (err) {
    db.close();
    throw err;
  }
}
