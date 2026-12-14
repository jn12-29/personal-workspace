import { workspaceHome } from "../../../packages/runtime/workspace.js";
process.env.WORKSPACE_HOME = workspaceHome;
await import("../../knowledge/server/reader.ts");
