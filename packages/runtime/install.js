import { join } from "node:path";
export function installRoutes(app, appDir, name) {
  app.get("/install/cli.tgz", (_req, res) =>
    res.download(join(appDir, "release", name + "-cli.tgz"), name + "-cli.tgz"),
  );
  app.get("/install/agent-guide", (_req, res) =>
    res
      .type("text/plain; charset=utf-8")
      .sendFile(join(appDir, "docs/AGENT_GUIDE.md")),
  );
}
