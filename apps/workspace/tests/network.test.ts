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
    loopbackProxyOrigin: "https://work.example",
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
        loopbackProxyOrigin: undefined,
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
