import { spawnSync } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const assets = await mkdtemp(join(tmpdir(), "xu-release-build-"));
try {
  const vite = spawnSync(
    process.execPath,
    [
      new URL("bin/vite.js", import.meta.resolve("vite/package.json")).pathname,
      "build",
      "--outDir",
      assets,
    ],
    { stdio: "inherit" },
  );
  if (vite.status !== 0) process.exitCode = vite.status ?? 1;
  else {
    const playwright = spawnSync(
      process.execPath,
      [
        new URL("cli.js", import.meta.resolve("@playwright/test/package.json"))
          .pathname,
        "test",
        ...process.argv.slice(2),
      ],
      {
        env: { ...process.env, PLANNER_TEST_ASSETS: assets },
        stdio: "inherit",
      },
    );
    process.exitCode = playwright.status ?? 1;
  }
} finally {
  await rm(assets, { recursive: true, force: true });
}
