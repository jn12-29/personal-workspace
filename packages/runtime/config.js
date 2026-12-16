import { BlockList, isIP } from "node:net";
import { normalizeIp } from "./access.js";

const tailscaleAddresses = new BlockList();
tailscaleAddresses.addSubnet("100.64.0.0", 10, "ipv4");
tailscaleAddresses.addSubnet("fd7a:115c:a1e0::", 48, "ipv6");

function tailscaleIp(value, field) {
  const ip = normalizeIp(value);
  if (!ip || !tailscaleAddresses.check(ip, isIP(ip) === 4 ? "ipv4" : "ipv6")) {
    throw new Error(`${field} must be a single Tailscale IP address`);
  }
  return ip;
}

export function serverSettings(server) {
  const loopbackAddress = server?.loopbackAddress ?? "127.0.0.1";
  if (isIP(loopbackAddress) !== 4 || !loopbackAddress.startsWith("127."))
    throw Error("Expected an IPv4 loopback address");
  const local = server?.bind === loopbackAddress;
  const bind = local
    ? loopbackAddress
    : tailscaleIp(server?.bind, "server.bind");
  if (isIP(bind) !== 4)
    throw new Error("server.bind must be the host Tailscale IPv4 address");
  const {
    port,
    allowedIps,
    hostnames = [],
    loopback = false,
    loopbackProxyOrigins = [],
  } = server;
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("server.port must be an integer from 1 to 65535");
  }
  if (!Array.isArray(allowedIps) || allowedIps.length === 0) {
    throw new Error("server.allowedIps must contain at least one client IP");
  }
  if (
    local &&
    allowedIps.some(
      (ip) => ![loopbackAddress, "127.0.0.1"].includes(normalizeIp(ip)),
    )
  )
    throw new Error("A loopback instance only authorizes local clients");
  if (typeof loopback !== "boolean")
    throw new Error("server.loopback must be a boolean");
  if (!Array.isArray(loopbackProxyOrigins))
    throw Error("server.loopbackProxyOrigins must be an array");
  if (loopbackProxyOrigins.length && !local && !loopback)
    throw Error("server.loopbackProxyOrigins requires a loopback listener");
  const proxyOrigins = loopbackProxyOrigins.map((value) => {
    const url = typeof value === "string" ? URL.parse(value) : null;
    if (url?.protocol !== "https:" || url.origin !== value)
      throw Error("Expected an exact HTTPS origin");
    return url;
  });

  const hostnamePattern =
    /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*$/i;
  if (
    !Array.isArray(hostnames) ||
    hostnames.some(
      (name) =>
        typeof name !== "string" ||
        !hostnamePattern.test(name) ||
        !/[a-z]/i.test(name),
    )
  ) {
    throw new Error("server.hostnames must contain exact MagicDNS names");
  }

  return {
    loopbackAddress,
    bind,
    port,
    loopback: !local && loopback,
    loopbackProxyOrigins: proxyOrigins,
    allowedIps: local
      ? [...new Set(["127.0.0.1", loopbackAddress])]
      : allowedIps.map((ip) => tailscaleIp(ip, "server.allowedIps entry")),
    hostnames: hostnames.map((name) => name.toLowerCase()),
  };
}

export function listenAddresses({ bind, loopback, loopbackAddress }) {
  return loopback ? [loopbackAddress, bind] : [bind];
}

export const defaultPort = 5193;
