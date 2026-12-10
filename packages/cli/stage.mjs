import { cp, readFile, writeFile, mkdir } from "node:fs/promises";
import { join } from "node:path";

export async function stageCli(directory) {
  await cp("cli", directory, { recursive: true });
  await mkdir(join(directory, "shared"));
  const path = join(directory, "package.json");
  const manifest = JSON.parse(await readFile(path, "utf8"));
  for (const name of ["transport.js", "setup.js", "profile.js"]) {
    await cp(new URL(name, import.meta.url), join(directory, "shared", name));
  }
  for (const name of [
    "connection.js",
    "setup.js",
    ...Object.values(manifest.bin),
  ]) {
    const path = join(directory, name);
    await writeFile(
      path,
      (await readFile(path, "utf8")).replaceAll(
        "../../../packages/cli/",
        "./shared/",
      ),
    );
  }
  manifest.files.push("shared");
  await writeFile(path, JSON.stringify(manifest, null, 2));
}
