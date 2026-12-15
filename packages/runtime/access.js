import { isIP, SocketAddress } from "node:net";

export function normalizeIp(address) {
  if (typeof address !== "string" || address.includes("%")) return;
  const version = isIP(address);
  if (version === 4) return address;
  if (version === 6) {
    const canonical = new SocketAddress({ address, family: "ipv6" }).address;
    return canonical.startsWith("::ffff:") && isIP(canonical.slice(7)) === 4
      ? canonical.slice(7)
      : canonical;
  }
}

/**
 * @param {{bind:string, port:number, allowedIps:string[], hostnames:string[]}} settings
 * @param {{tls?: boolean, dev?: boolean, proxyOrigins?: URL[]}} [options] */
export function enforceAccess(
  { bind, port, allowedIps, hostnames },
  { tls = false, dev = false, proxyOrigins = [] } = {},
) {
  const allowedClients = new Set(allowedIps);
  const bindHost = isIP(bind) === 6 ? `[${bind}]` : bind;
  const origins = new Map();

  for (const host of [bindHost, ...hostnames]) {
    const authority = `${host}:${port}`;
    const origin = new URL(`${tls ? "https" : "http"}://${authority}`).origin;
    origins.set(authority, origin);
    if (port === (tls ? 443 : 80)) origins.set(host, origin);
  }
  for (const url of proxyOrigins) origins.set(url.host, url.origin);

  return (req, res, next) => {
    const client = normalizeIp(req.socket.remoteAddress);
    const origin = origins.get(req.headers.host?.toLowerCase());

    if (!allowedClients.has(client) || !origin) {
      return res.sendStatus(403);
    }

    if (
      req.method !== "GET" &&
      req.method !== "HEAD" &&
      req.headers.origin !== origin
    ) {
      return res.sendStatus(403);
    }

    res.set({
      "Content-Security-Policy": [
        "default-src 'self'",
        "script-src 'self'",
        dev ? "style-src 'self' 'unsafe-inline'" : "style-src 'self'",
        "object-src 'none'",
        "base-uri 'none'",
        "form-action 'self'",
        "frame-ancestors 'none'",
      ].join("; "),
      "Cross-Origin-Resource-Policy": "same-origin",
      "X-Content-Type-Options": "nosniff",
    });
    next();
  };
}

export function privateAccess(settings, dev = false) {
  const {
    loopbackAddress = "127.0.0.1",
    loopbackProxyOrigins,
    port,
  } = settings;
  const primary = enforceAccess(settings, {
    tls: !!settings.tls,
    dev,
    proxyOrigins:
      settings.bind === loopbackAddress ? loopbackProxyOrigins : undefined,
  });
  if (!settings.loopback) return primary;
  const local = enforceAccess(
    {
      bind: loopbackAddress,
      port,
      allowedIps: ["127.0.0.1", loopbackAddress],
      hostnames: ["localhost"],
    },
    { proxyOrigins: loopbackProxyOrigins },
  );
  return (req, res, next) =>
    (req.socket.localAddress === loopbackAddress ? local : primary)(
      req,
      res,
      next,
    );
}
