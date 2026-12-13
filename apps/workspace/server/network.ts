import {
  defaultPorts,
  loadNetwork,
  networkSettings,
} from "../../../packages/runtime/config.js";
export function network(env = process.env) {
  if (env.WORKSPACE_NETWORK) return loadNetwork(env.WORKSPACE_NETWORK);
  const ports = Object.fromEntries(
    Object.entries(defaultPorts).map(([name, port]) => [
      name,
      Number(env[name.toUpperCase() + "_PORT"] ?? port),
    ]),
  );
  const origins = Object.fromEntries(
    Object.keys(defaultPorts).map((name) => [
      name,
      env[name.toUpperCase() + "_ORIGIN"] || undefined,
    ]),
  );
  return networkSettings({
    loopbackAddress: env.WORKSPACE_LOOPBACK,
    ports,
    origins,
  });
}
