import express from "express";
import { request } from "node:http";
import { fileURLToPath } from "node:url";
import { privateAccess } from "../../../packages/runtime/access.js";
import { network } from "./network.ts";
const services = network();
const { workspace } = services;
const {
  loopbackAddress: bind,
  port,
  loopbackProxyOrigin: proxyOrigin,
} = workspace;
const planner = services.planner.port,
  knowledge = services.knowledge.port;
const app = express();
app.disable("x-powered-by");
app.use(privateAccess(workspace));
app.use((req, res, next) => {
  res.set({
    "Cache-Control": "no-store",
    "Content-Security-Policy":
      "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; worker-src 'self' blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
  });
  if (req.path === "/origins") {
    const remote = req.headers.host === proxyOrigin?.host;
    const host = req.socket.localAddress === bind ? bind : req.hostname;
    const origin = (service: typeof services.planner) =>
      remote
        ? service.loopbackProxyOrigin?.origin
        : "http://" + host + ":" + service.port;
    res.json({
      planner: origin(services.planner),
      knowledge: origin(services.knowledge),
    });
    return;
  }
  const isNote = req.path.startsWith("/knowledge/api/agent/");
  const attachment = req.path.startsWith("/a/");
  if (
    !isNote &&
    !attachment &&
    !req.path.startsWith("/api/") &&
    !req.path.startsWith("/install/")
  )
    return next();
  const target = isNote || attachment ? knowledge : planner;
  const headers: Record<string, string> = {
    origin: "http://" + bind + ":" + target,
  };
  for (const name of ["content-type", "content-length", "range"])
    if (req.headers[name]) headers[name] = String(req.headers[name]);
  const upstream = request(
    {
      hostname: bind,
      localAddress: bind,
      port: target,
      path: isNote ? req.url.slice("/knowledge".length) : req.url,
      method: req.method,
      headers,
    },
    (response) => {
      res.status(response.statusCode!);
      for (const name of [
        "content-type",
        "content-length",
        "content-disposition",
        "content-range",
        "accept-ranges",
      ])
        if (response.headers[name])
          res.set(name, String(response.headers[name]));
      response.pipe(res);
    },
  );
  upstream.on("error", () => {
    if (!res.headersSent)
      res.status(502).json({
        message: "无法连接到" + (target === knowledge ? "知识库" : "规划服务"),
      });
    else res.destroy();
  });
  res.on("close", () => upstream.destroy());
  req.pipe(upstream);
});
app.use(
  express.static(fileURLToPath(new URL("../dist/", import.meta.url)), {
    cacheControl: false,
  }),
);
for (const address of new Set([bind, workspace.bind]))
  app.listen(port, address, () =>
    console.log("Workspace http://" + address + ":" + port),
  );
