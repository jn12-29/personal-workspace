import { createHash, randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import {
  access,
  cp,
  link,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rename,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { backup } from "node:sqlite";

import { z } from "zod";
import { defaultRetention } from "../../../packages/runtime/workspace.js";
import { addDays, localDay } from "../shared/dates.ts";
import type { BackupStatus } from "../shared/model.ts";
import { databaseFile } from "./config.js";
import {
  integrity,
  migrate,
  openDatabase,
  schemaVersion,
  versionOf,
} from "./db.ts";
import { importJson } from "./export.ts";

export interface Storage {
  dataDir: string;
  backupDir: string;
  syncDir?: string;
  retention?: { daily: number; weekly: number; monthly: number };
}

const emptyStatus: BackupStatus = {
  lastSuccess: null,
  lastError: null,
  copiedAt: null,
};
const namePrefix = "workspace-";
const statusFile = (storage: Storage) =>
  join(storage.dataDir, "backup-status.json");
const manifestSchema = z.strictObject({
  format: z.literal("xu.sqlite"),
  version: z.literal(1),
  schemaVersion: z.number().int().min(0).max(schemaVersion),
  hash: z.string().regex(/^[a-f0-9]{64}$/),
  at: z.iso.datetime(),
  reason: z.enum(["manual", "scheduled", "pre-migration", "pre-restore"]),
});
type Manifest = z.infer<typeof manifestSchema>;
type Reason = Manifest["reason"];

export { lockData } from "../../../packages/runtime/lock.ts";
import { lockData } from "../../../packages/runtime/lock.ts";
export async function backupStatus(storage: Storage): Promise<BackupStatus> {
  try {
    return JSON.parse(
      await readFile(statusFile(storage), "utf8"),
    ) as BackupStatus;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return emptyStatus;
    throw error;
  }
}

async function saveStatus(storage: Storage, value: BackupStatus) {
  const temporary = statusFile(storage) + "." + randomUUID();
  try {
    await writeFile(temporary, JSON.stringify(value), { mode: 0o600 });
    await rename(temporary, statusFile(storage));
  } finally {
    await rm(temporary, { force: true });
  }
}

async function hash(path: string) {
  const value = createHash("sha256");
  for await (const bytes of createReadStream(path)) value.update(bytes);
  return value.digest("hex");
}

async function copyDatabase(sourcePath: string, target: string) {
  const source = openDatabase(sourcePath, true);
  try {
    await backup(source, target);
  } finally {
    source.close();
  }
}

async function snapshot(sourcePath: string, target: string) {
  await copyDatabase(sourcePath, target);
  const output = openDatabase(target);
  try {
    output.exec("PRAGMA journal_mode = DELETE");
    integrity(output);
    return versionOf(output);
  } finally {
    output.close();
  }
}

type Point = { at: string; hash: string; name: string };
const snapshotName = /^workspace-[0-9TZ.-]+-[a-f0-9-]{36}$/;
const catalogSchema = z.strictObject({
  id: z.uuid(),
  points: z
    .array(
      manifestSchema.pick({ at: true, hash: true }).extend({
        name: z.string().regex(snapshotName),
      }),
    )
    .min(1),
});
const shanghai = (date: string) => localDay(new Date(date), "Asia/Shanghai");
const monday = (day: string) =>
  addDays(day, -((new Date(day).getUTCDay() + 6) % 7));

export function retainedPoints(
  points: Point[],
  now: string,
  limits = defaultRetention,
) {
  const today = shanghai(now);
  const month = new Date(today.slice(0, 7) + "-01");
  month.setUTCMonth(month.getUTCMonth() + 1 - limits.monthly);
  const cutoffs = [
    addDays(today, 1 - limits.daily),
    addDays(monday(today), 7 * (1 - limits.weekly)),
    month.toISOString().slice(0, 7),
  ];
  const used = new Set<string>();
  return points
    .toSorted((a, b) => Date.parse(b.at) - Date.parse(a.at))
    .filter((point, index) => {
      const day = shanghai(point.at);
      const keys = [day, monday(day), day.slice(0, 7)];
      let keep = index === 0;
      keys.forEach((key, i) => {
        const slot = i + ":" + key;
        if (key >= cutoffs[i] && !used.has(slot)) {
          used.add(slot);
          keep = true;
        }
      });
      return keep;
    });
}

async function inventory(dir: string) {
  const file = join(dir, ".retention.json");
  const previous = await readFile(file, "utf8").catch(
    (error: NodeJS.ErrnoException) => {
      if (error.code !== "ENOENT") throw error;
      return null;
    },
  );
  const catalog =
    previous === null
      ? { id: randomUUID(), points: [] as Point[] }
      : catalogSchema.parse(JSON.parse(previous));
  const snapshots: Point[] = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (!entry.isDirectory() || !snapshotName.test(entry.name)) continue;
    const path = join(dir, entry.name);
    const manifest = manifestSchema.parse(
      JSON.parse(await readFile(join(path, "manifest.json"), "utf8")),
    );
    if ((await hash(join(path, databaseFile))) !== manifest.hash)
      throw Error("Archived snapshot checksum does not match.");
    snapshots.push({ name: entry.name, at: manifest.at, hash: manifest.hash });
  }
  const files = new Map(snapshots.map((s) => [s.name, s.hash]));
  if (catalog.points.some((p) => files.get(p.name) !== p.hash))
    throw Error("Missing retained snapshot. Check the backup directory.");
  return { file, catalog, snapshots };
}

async function publish(storage: Storage, staging: string, manifest: Manifest) {
  const { file, catalog, snapshots } = await inventory(storage.backupDir);
  const { hash: digest, at } = manifest;
  // A calendar point references immutable content. Repeated checks add no database files.
  const names = new Map<string, string>();
  for (const point of [...catalog.points, ...snapshots]) {
    if (!names.has(point.hash)) names.set(point.hash, point.name);
  }
  let name = names.get(digest);
  if (!name) {
    name = namePrefix + at.replaceAll(":", "-") + "-" + randomUUID();
    await writeFile(
      join(staging, "manifest.json"),
      JSON.stringify(manifest, null, 2),
      { mode: 0o600 },
    );
    await rename(staging, join(storage.backupDir, name));
    names.set(digest, name);
  }
  const points = retainedPoints(
    [{ name, at, hash: digest }, ...catalog.points, ...snapshots],
    at,
    storage.retention,
  ).map((p) => ({ ...p, name: names.get(p.hash)! }));
  const path = join(storage.backupDir, name);
  const keep = new Set(points.map((p) => p.name));
  const temp = file + "." + randomUUID();
  await writeFile(temp, JSON.stringify({ id: catalog.id, points }), {
    mode: 0o600,
  });
  await rename(temp, file);
  return {
    path,
    async prune() {
      for (const item of snapshots) {
        if (!keep.has(item.name))
          await rm(join(storage.backupDir, item.name), { recursive: true });
      }
    },
  };
}

async function copySnapshot(path: string, syncDir: string) {
  await mkdir(syncDir, { recursive: true });
  const target = join(syncDir, basename(path));
  if (await stat(target).catch(() => null)) return;
  const temporary = await mkdtemp(join(dirname(syncDir), ".planner-sync-"));
  try {
    await cp(path, temporary, { recursive: true });
    await rename(temporary, target);
  } finally {
    await rm(temporary, { force: true, recursive: true });
  }
}

const issue = (error: unknown) =>
  (error as NodeJS.ErrnoException).code ?? "BACKUP_FAILED";

export async function backupDatabase(
  storage: Storage,
  reason: Reason = "manual",
) {
  const previous = await backupStatus(storage);
  let path = "";
  let staging: string | undefined;
  let result: BackupStatus = previous;
  try {
    await mkdir(storage.backupDir, { recursive: true });
    staging = await mkdtemp(
      join(dirname(storage.backupDir), ".planner-snapshot-"),
    );
    const target = join(staging, databaseFile);
    const version = await snapshot(join(storage.dataDir, databaseFile), target);
    const at = new Date().toISOString();
    const manifest: Manifest = {
      format: "xu.sqlite",
      version: 1,
      schemaVersion: version,
      hash: await hash(target),
      at,
      reason,
    };
    const published = await publish(storage, staging, manifest);
    path = published.path;
    result = { ...previous, lastSuccess: at, lastError: null };
    if (storage.syncDir) {
      try {
        await copySnapshot(path, storage.syncDir);
        result.copiedAt = new Date().toISOString();
      } catch (error) {
        result.lastError = "SYNC_COPY: " + issue(error);
      }
    }
    if (!result.lastError) await published.prune();
    await saveStatus(storage, result);
    return { path, ...result };
  } catch (error) {
    await saveStatus(storage, { ...result, lastError: issue(error) }).catch(
      () => {},
    );
    throw error;
  } finally {
    if (staging) await rm(staging, { force: true, recursive: true });
  }
}

export function createBackups(storage: Storage) {
  const hour = 60 * 60 * 1000;
  let timer: NodeJS.Timeout | undefined;
  let checking: Promise<void> | undefined;
  let active: ReturnType<typeof backupDatabase> | undefined;

  function run(reason: "manual" | "scheduled") {
    return (active ??= backupDatabase(storage, reason).finally(() => {
      active = undefined;
    }));
  }

  async function check() {
    try {
      const { lastSuccess } = await backupStatus(storage);
      if (!lastSuccess || Date.now() - Date.parse(lastSuccess) >= 24 * hour)
        await run("scheduled");
    } catch (error) {
      console.error("Scheduled backup failed:", issue(error));
    }
  }

  function tick() {
    return (checking ??= check().finally(() => {
      checking = undefined;
    }));
  }

  return {
    status: () => backupStatus(storage),
    manual: () => run("manual"),
    start() {
      timer = setInterval(tick, hour);
      timer.unref();
      return tick();
    },
    async stop() {
      clearInterval(timer);
      await checking;
      await active?.catch(() => {});
    },
  };
}

export async function restoreDatabase(
  storage: Storage,
  input: string,
  { preserveSchema = false, workspace = false } = {},
) {
  const release = await lockData(storage.dataDir);
  const directory = await mkdtemp(join(storage.dataDir, ".restore-")).catch(
    async (error) => {
      await release();
      throw error;
    },
  );
  try {
    const staged = join(directory, databaseFile);
    const directoryInput = (await stat(input)).isDirectory();
    if (directoryInput || workspace) {
      let expectedVersion: number | undefined;
      if (directoryInput) {
        const manifest = manifestSchema.parse(
          JSON.parse(await readFile(join(input, "manifest.json"), "utf8")),
        );
        await cp(join(input, databaseFile), staged);
        if ((await hash(staged)) !== manifest.hash)
          throw new Error("Snapshot checksum does not match.");
        expectedVersion = manifest.schemaVersion;
      } else {
        await copyDatabase(input, staged);
      }
      const db = openDatabase(staged);
      try {
        if (expectedVersion !== undefined && versionOf(db) !== expectedVersion)
          throw new Error("Snapshot schema version does not match.");
        integrity(db);
        if (!preserveSchema) migrate(db);
        if (versionOf(db) > 0)
          db.prepare("UPDATE meta SET epoch = ? WHERE id = 1").run(
            randomUUID(),
          );
        if (workspace) {
          if (
            db.prepare("SELECT schema_version FROM knowledge_meta").get()
              ?.schema_version !== 1
          )
            throw Error("Expected a Workspace snapshot");
          db.prepare("UPDATE knowledge_meta SET epoch=?").run(randomUUID());
        }
        if (versionOf(db) >= 6)
          db.exec(
            "UPDATE change_sets SET data=json_set(data,'$.file.epoch',(SELECT epoch FROM meta)) WHERE state='open'",
          );
        integrity(db);
      } finally {
        db.close();
      }
    } else {
      if (preserveSchema)
        throw new Error("Binary rollback requires a verified SQLite snapshot.");
      const db = openDatabase(staged);
      try {
        importJson(db, await readFile(input, "utf8"));
        integrity(db);
      } finally {
        db.close();
      }
    }

    const live = join(storage.dataDir, databaseFile);
    const exists = await access(live).then(
      () => true,
      (error: NodeJS.ErrnoException) => {
        if (error.code === "ENOENT") return false;
        throw error;
      },
    );
    let previousPath: string | null = null;
    if (exists) {
      const original = openDatabase(live);
      try {
        if (
          !workspace &&
          original
            .prepare("SELECT 1 FROM sqlite_schema WHERE name='knowledge_meta'")
            .get()
        )
          throw Error("Use Workspace restore for a shared database");
        await backupDatabase(storage, "pre-restore");
        original.exec(
          "PRAGMA wal_checkpoint(TRUNCATE); PRAGMA journal_mode = DELETE;",
        );
      } finally {
        original.close();
      }
      previousPath = join(
        storage.dataDir,
        "before-restore-" + randomUUID() + ".sqlite",
      );
      await link(live, previousPath);
    }
    await rename(staged, live);
    return { path: live, previousPath };
  } finally {
    await rm(directory, { recursive: true, force: true });
    await release();
  }
}
