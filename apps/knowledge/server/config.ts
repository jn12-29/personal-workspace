import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { workspaceHome } from "../../../packages/runtime/workspace.js";
export const appDir = fileURLToPath(new URL("../", import.meta.url));
export const publicDir = resolve(
  process.env.KNOWLEDGE_PUBLIC_DIR ?? join(workspaceHome, "Public"),
);
export const publicFile = join(publicDir, "published.sqlite");
export const publicPort = Number(
  process.env.KNOWLEDGE_PUBLIC_PORT ??
    (process.env.KNOWLEDGE_ENV === "development" ? 5186 : 5184),
);
export const publicOrigin = new URL(
  process.env.KNOWLEDGE_PUBLIC_ORIGIN ?? "http://127.0.0.1:" + publicPort,
).origin;
