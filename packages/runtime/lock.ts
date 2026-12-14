import { join } from "node:path";
import { mkdir } from "node:fs/promises";
import lockfile from "proper-lockfile";
export async function lockData(directory: string) {
  await mkdir(directory, { recursive: true });
  try {
    return await lockfile.lock(directory, {
      stale: 10000,
      update: 3000,
      lockfilePath: join(directory, ".writer.lock"),
    });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ELOCKED") {
      throw new Error(
        "The data directory is in use. Stop the running service before restoring or starting another instance.",
      );
    }
    throw error;
  }
}
