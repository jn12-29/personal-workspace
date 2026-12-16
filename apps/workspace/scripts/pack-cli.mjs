import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import app from "../package.json" with { type: "json" };
import cli from "../cli/package.json" with { type: "json" };

assert.equal(cli.version, app.version);
assert.equal(cli.license, app.license);
const directory = resolve(process.argv[2] ?? "release");
const staging = await mkdtemp(join(tmpdir(), "workspace-cli-"));
try {
  const source = resolve("cli");
  const [report] = JSON.parse(
    execFileSync(
      "npm",
      ["pack", source, "--json", "--pack-destination", staging],
      { encoding: "utf8" },
    ),
  );

  assert.equal(report.version, cli.version);
  const archive = await readFile(join(staging, report.filename));
  const digest = createHash("sha256").update(archive).digest("hex");
  await mkdir(directory, { recursive: true });
  await writeFile(join(directory, "workspace-cli.tgz"), archive, {});
  await writeFile(
    join(directory, "SHA256SUMS"),
    digest + "  workspace-cli.tgz\n",
    {},
  );
  console.log(`Packed Personal Workspace CLI ${cli.version} in ${directory}`);
} finally {
  await rm(staging, { recursive: true, force: true });
}
