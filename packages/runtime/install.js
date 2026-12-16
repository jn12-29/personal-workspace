import { fileURLToPath } from "node:url";
import { join } from "node:path";
export function installRoutes(app) {
  const appDir = fileURLToPath(
    new URL("../../apps/workspace/", import.meta.url),
  );
  app.get("/install/cli.tgz", (_req, res) =>
    res.download(
      join(appDir, "release", "workspace-cli.tgz"),
      "workspace-cli.tgz",
    ),
  );
  app.get("/install/agent-guide", (_req, res) =>
    res
      .type("text/plain; charset=utf-8")
      .sendFile(join(appDir, "docs/AGENT_GUIDE.md")),
  );
}
