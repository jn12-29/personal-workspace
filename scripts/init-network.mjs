import { createServer } from "node:net";
import { once } from "node:events";
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { parse, stringify } from "yaml";
import {
  defaultPorts,
  listenAddresses,
  serverSettings,
} from "../packages/runtime/config.js";

async function available(hosts, port) {
  const sockets = [];
  try {
    for (const host of hosts) {
      const socket = createServer().listen({ host, port });
      await once(socket, "listening");
      sockets.push(socket);
    }
    return true;
  } catch (error) {
    if (error.code === "EADDRINUSE") return false;
    throw error;
  } finally {
    for (const socket of sockets) socket.close();
  }
}

export async function allocateNetwork(input) {
  const bind = input.bind ?? input.loopbackAddress ?? "127.0.0.1";
  const config = {
    bind,
    allowedIps: [bind],
    hostnames: ["localhost"],
    loopback: true,
    port: defaultPorts.workspace,
    ...input,
  };
  const defaults = serverSettings(config);
  const hosts = listenAddresses(defaults);
  if (input.port === undefined) {
    while (!(await available(hosts, config.port))) config.port++;
    serverSettings(config);
  }
  return config;
}

if (import.meta.main) {
  const [output, source] = process.argv.slice(2);
  if (!output)
    throw Error("Usage: node scripts/init-network.mjs OUTPUT [INPUT]");
  const settings = await allocateNetwork(
    source ? parse(await readFile(source, "utf8")) : {},
  );
  await writeFile(resolve(output), stringify(settings), {
    flag: "wx",
    mode: 0o600,
  });
  console.log(settings.port);
}
