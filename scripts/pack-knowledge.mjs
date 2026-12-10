import { stageCli } from "../packages/cli/stage.mjs";
import { mkdtemp, mkdir, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
const stage = await mkdtemp(join(tmpdir(), "knowledge-cli-"));
try {
  await stageCli(join(stage, "source"));
  const cli = JSON.parse(await readFile("cli/package.json"));
  assert.equal(cli.version, JSON.parse(await readFile("package.json")).version);
  const [report] = JSON.parse(
    execFileSync("npm", [
      "pack",
      join(stage, "source"),
      "--json",
      "--pack-destination",
      stage,
    ]),
  );
  const archive = await readFile(join(stage, report.filename));
  await mkdir("release", { recursive: true });
  await writeFile("release/knowledge-cli.tgz", archive);
  await writeFile(
    "release/SHA256SUMS",
    createHash("sha256").update(archive).digest("hex") +
      "  knowledge-cli.tgz\n",
  );
} finally {
  await rm(stage, { recursive: true, force: true });
}
