import { readFileSync } from "node:fs";
import { isAbsolute } from "node:path";
import { parse } from "yaml";
import {
  defaultPorts,
  serverSettings,
} from "../../../packages/runtime/config.js";
export function network(env = process.env) {
  if (env.WORKSPACE_NETWORK) {
    if (!isAbsolute(env.WORKSPACE_NETWORK))
      throw Error("Specify an absolute network file");
    return serverSettings(parse(readFileSync(env.WORKSPACE_NETWORK, "utf8")));
  }
  const bind = env.WORKSPACE_LOOPBACK ?? "127.0.0.1";
  return serverSettings({
    bind,
    loopbackAddress: bind,
    port: Number(env.WORKSPACE_PORT ?? defaultPorts.workspace),
    allowedIps: [bind],
    hostnames: ["localhost"],
    loopbackProxyOrigins: env.WORKSPACE_ORIGINS?.split(",") || [],
  });
}
