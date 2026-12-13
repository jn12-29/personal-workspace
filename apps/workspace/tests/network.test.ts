import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:net";
import { allocateNetwork } from "../../../scripts/init-network.mjs";
import {
  networkSettings,
  defaultPorts,
} from "../../../packages/runtime/config.js";
import { privateAccess } from "../../../packages/runtime/access.js";

test("Automatic allocation skips occupied and reserved ports", async () => {
  const listener = createServer();
  try {
    listener.listen(defaultPorts.workspace, "127.0.0.1");
    await once(listener, "listening").catch((e) => {
      if (e.code !== "EADDRINUSE") throw e;
    });
    const { ports } = await allocateNetwork({
      ports: { planner: defaultPorts.workspace + 1 },
    });
    assert.ok(ports.workspace > defaultPorts.workspace + 1);
    assert.equal(ports.planner, defaultPorts.workspace + 1);
  } finally {
    if (listener.listening) listener.close();
  }
});
test("The three private endpoints share an exact Tailnet allowlist and reject proxy hosts on the network", () => {
  const config = {
    bind: "100.64.0.1",
    allowedIps: ["100.64.0.2"],
    loopbackAddress: "127.0.0.2",
    hostnames: [],
    ports: defaultPorts,
    origins: {
      workspace: "https://work.example",
      planner: "https://plan.example",
      knowledge: "https://notes.example",
    },
  };
  assert.throws(() => networkSettings({ ...config, allowedIps: [] }));
  assert.throws(() =>
    networkSettings({ ...config, loopbackAddress: "0.0.0.0" }),
  );
  assert.throws(() =>
    networkSettings({
      ...config,
      ports: { ...defaultPorts, planner: defaultPorts.workspace },
    }),
  );
  for (const endpoint of Object.values(networkSettings(config))) {
    assert.equal(endpoint.loopbackAddress, config.loopbackAddress);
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
  }
});
