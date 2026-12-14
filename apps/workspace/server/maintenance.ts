import { databaseFile } from "../../../packages/runtime/workspace.js";
import { backup, DatabaseSync } from "node:sqlite";
import { link, mkdtemp, rm, stat } from "node:fs/promises";
import { join, resolve } from "node:path";
import { lockData } from "../../../packages/runtime/lock.ts";
import {
  backupDatabase,
  restoreDatabase,
} from "../../planner/server/backup.ts";
import { migrate, integrity, transaction } from "../../planner/server/db.ts";
import { openStore } from "../../knowledge/server/storage.ts";
import { copyKnowledge } from "../../knowledge/server/maintenance.ts";
import { rebuildPublic } from "../../knowledge/server/publication.ts";
import { live, openWorkspace, storage } from "./storage.ts";

process.umask(0o077);
const [action, first, second] = process.argv.slice(2);

// The source files are stopped, independent databases. Never modify either one.
async function combine(planner: string, knowledge: string) {
  const release = await lockData(storage.dataDir);
  try {
    const dir = await mkdtemp(join(storage.dataDir, ".combine-"));
    try {
      const staged = join(dir, databaseFile);
      const source = new DatabaseSync(resolve(planner), { readOnly: true });
      try {
        source.prepare("SELECT id FROM items LIMIT 1").get();
        await backup(source, staged);
      } finally {
        source.close();
      }
      const db = openStore(staged, ":memory:");
      try {
        migrate(db);
        await stat(knowledge);
        db.prepare("ATTACH DATABASE ? AS snapshot").run(resolve(knowledge));
        if (
          db.prepare("PRAGMA snapshot.user_version").get()?.user_version !== 1
        )
          throw Error("Expected the original Knowledge database");
        transaction(db, () => {
          db.exec(
            "DELETE FROM knowledge_meta; INSERT INTO knowledge_meta SELECT epoch,revision,1 FROM snapshot.meta",
          );
          copyKnowledge(db);
        });
        integrity(db);
      } finally {
        db.close();
      }
      await link(staged, live);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  } finally {
    await release();
  }
}

if (action === "backup") {
  console.log(
    (
      await backupDatabase(
        storage,
        process.env.WORKSPACE_BACKUP_STATUS ? "scheduled" : "manual",
      )
    ).path,
  );
} else {
  if (action === "combine" && first && second) await combine(first, second);
  else if (action === "restore" && first) {
    if (!(await stat(first)).isDirectory())
      throw Error("Specify a Workspace snapshot directory");
    await restoreDatabase(storage, first, { workspace: true });
  } else
    throw Error(
      "Expected backup, restore <snapshot directory> or combine <planner file> <knowledge file>",
    );
  const release = await lockData(storage.dataDir);
  try {
    const db = openWorkspace();
    try {
      transaction(db, () => rebuildPublic(db));
    } finally {
      db.close();
    }
  } finally {
    await release();
  }
  console.log(live);
}
