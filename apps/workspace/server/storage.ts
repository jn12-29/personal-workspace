import { fileURLToPath } from "node:url";
import { join, resolve, relative, isAbsolute } from "node:path";
import { mkdirSync, chmodSync } from "node:fs";

import { openStore } from "../../knowledge/server/storage.ts";
import { migrate } from "../../planner/server/db.ts";
import {
  workspaceHome as home,
  workspaceStorage as storage,
  databaseFile,
} from "../../../packages/runtime/workspace.js";

const publicDir = resolve(
  process.env.KNOWLEDGE_PUBLIC_DIR ?? join(home, "Public"),
);
const publicFile = join(publicDir, "published.sqlite");
export { storage };
export const live = join(storage.dataDir, databaseFile);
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
