import { get } from "node:http";
import { services } from "./services.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:net";
import { allocateNetwork } from "../../../scripts/init-network.mjs";
import {
  serverSettings,
  defaultPorts,
  listenAddresses,
} from "../../../packages/runtime/config.js";
import { privateAccess } from "../../../packages/runtime/access.js";

test("Automatic allocation skips an occupied port and respects explicit ports", async () => {
  const listener = createServer();
  try {
    listener.listen(defaultPorts.workspace, "127.0.0.1");
    await once(listener, "listening").catch((e) => {
      if (e.code !== "EADDRINUSE") throw e;
    });
    assert.ok((await allocateNetwork({})).port > defaultPorts.workspace);
    assert.equal((await allocateNetwork({ port: 5555 })).port, 5555);
  } finally {
    if (listener.listening) listener.close();
  }
});
test("The shared listener checks exact Tailnet addresses and rejects public hosts on the private network", () => {
  const config = {
    bind: "100.64.0.1",
    allowedIps: ["100.64.0.2"],
    loopbackAddress: "127.0.0.2",
    hostnames: [],
    port: defaultPorts.workspace,
    loopback: true,
    loopbackProxyOrigins: ["https://work.example"],
  };
  assert.throws(() => serverSettings({ ...config, allowedIps: [] }));
  assert.throws(() =>
    serverSettings({ ...config, loopbackAddress: "0.0.0.0" }),
  );
  const endpoint = serverSettings(config);
  assert.equal(endpoint.loopbackAddress, config.loopbackAddress);
  assert.deepEqual(listenAddresses(endpoint), [
    config.loopbackAddress,
    config.bind,
  ]);
  assert.deepEqual(
    listenAddresses(
      serverSettings({
        ...config,
        loopback: false,
        loopbackProxyOrigins: undefined,
      }),
    ),
    [config.bind],
  );
  const check = privateAccess(endpoint);
  const host = config.bind + ":" + endpoint.port;
  function status(
    remoteAddress: string,
    authority = host,
    origin = "http://" + host,
  ) {
    let code = 0;
    check(
      {
        socket: { remoteAddress, localAddress: endpoint.bind },
        method: "POST",
        headers: { host: authority, origin },
      },
      {
        sendStatus: (n: number) => {
          code = n;
        },
        set: () => {},
      },
      () => {
        code = 200;
      },
    );
    return code;
  }
  assert.equal(status("100.64.0.2"), 200);
  assert.equal(status("100.64.0.3"), 403);
  assert.equal(
    status("100.64.0.2", "work.example", "https://work.example"),
    403,
  );
  assert.equal(status("100.64.0.2", host, "https://work.example"), 403);
});

test("Each proxy host accepts writes only from its own HTTPS origin", () => {
  const config = {
    bind: "127.0.0.1",
    allowedIps: ["127.0.0.1"],
    port: 5193,
    loopbackProxyOrigins: ["https://work.example", "https://other.test"],
  };
  for (const bad of [
    "http://work.example",
    "https://work.example/path",
    "https://a@work.example",
  ]) {
    assert.throws(() =>
      serverSettings({ ...config, loopbackProxyOrigins: [bad] }),
    );
  }
  const check = privateAccess(serverSettings(config));
  for (const host of ["work.example", "other.test", "unknown.test"]) {
    for (const origin of config.loopbackProxyOrigins) {
      let status = 0;
      check(
        {
          socket: { remoteAddress: config.bind },
          method: "POST",
          headers: { host, origin },
        },
        {
          sendStatus: (code: number) => {
            status = code;
          },
          set: () => {},
        },
        () => {
          status = 200;
        },
      );
      assert.equal(status, origin === "https://" + host ? 200 : 403);
    }
  }
});

test("Installation links use the validated request authority", async (t) => {
  const origins = ["https://work.example", "https://other.test"];
  const app = await services(origins);
  t.after(app.stop);
  function links(host: string) {
    return new Promise<[number | undefined, string]>((resolve, reject) => {
      get(app.origin + "/origins", { headers: { Host: host } }, (res) => {
        let body = "";
        res.on("data", (chunk) => {
          body += chunk;
        });
        res.on("end", () => resolve([res.statusCode, body]));
      }).on("error", reject);
    });
  }
  for (const origin of origins) {
    const [status, body] = await links(new URL(origin).host);
    assert.equal(status, 200);
    assert.deepEqual(JSON.parse(body), {
      planner: origin,
      knowledge: origin + "/knowledge",
    });
  }
  assert.equal((await links("unlisted.example"))[0], 403);
});
