#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { planner } from "./planner.js";
import { knowledge } from "./knowledge.js";

import {
  config,
  selectedServer,
  configure,
  initializeAgentWorkspace,
} from "./profile.js";
import { parseArgs } from "node:util";
import packageInfo from "./package.json" with { type: "json" };
import { help } from "./help.js";
import {
  authenticationFor,
  authenticationStatus,
  requester,
  serverOrigin,
  usage,
  verifyConnection,
} from "./connection.js";
function format(data, json) {
  if (typeof data === "string") return data.trimEnd();
  if (json || !process.stdout.isTTY) return JSON.stringify(data);
  if (data.mode && data.latencyMs !== undefined)
    return `${data.server} · ${data.mode} · CLI ${data.cliVersion} · server ${data.serverVersion} · auth ${data.auth.active ? data.auth.type : "none"} · ${data.latencyMs} ms`;
  if (typeof data.message === "string")
    return data.message + (data.undoId ? "\nUndo: " + data.undoId : "");
  if (Array.isArray(data.items))
    return data.items.length
      ? data.items.map(({ id, title }) => `${title}  ${id}`).join("\n")
      : "No items.";
  return JSON.stringify(data, null, 2);
}

try {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      order: { type: "string" },
      out: { type: "string" },
      pending: { type: "boolean" },
      socket: { type: "string" },
      help: { type: "boolean", short: "h" },
      version: { type: "boolean", short: "V" },
      server: { type: "string" },
      json: { type: "boolean" },
      file: { type: "string" },
      context: { type: "string" },
      offset: { type: "string" },
      full: { type: "boolean" },
      direct: { type: "boolean" },
      limit: { type: "string" },
      scope: { type: "string" },
      parent: { type: "string" },
      attention: { type: "string" },
      planned: { type: "string" },
      due: { type: "string" },
      item: { type: "string" },
      type: { type: "string" },
      days: { type: "string" },
      depth: { type: "string" },
      from: { type: "string" },
      to: { type: "string" },
      link: { type: "string" },
      date: { type: "string" },
      "remind-on-home": { type: "boolean" },
      stdin: { type: "boolean" },
      group: { type: "string" },
      action: { type: "string" },
      select: { type: "string" },
      all: { type: "boolean" },
      replace: { type: "string" },
      "base-version": { type: "string" },
    },
  });
  const [topic, ...args] = positionals;
  const module =
    topic === "planner" ? planner : topic === "knowledge" ? knowledge : null;
  const [command, operation, argument, ...extra] = module ? args : positionals;
  let result;
  if (values.version) console.log(packageInfo.version);
  else if (!command || command === "help" || values.help) {
    console.log(help(topic === "help" ? args : positionals));
  } else if (values.socket && (values.server || topic === "config"))
    usage("Use --socket without --server or config.");
  else if (topic === "config")
    result = await configure(values, operation, argument, extra);
  else {
    if (!module && !(["describe", "doctor"].includes(topic) && !operation))
      usage("Run workspace --help.");
    const stored = values.socket ? {} : config();
    const origin = values.socket
      ? "http://localhost"
      : serverOrigin(selectedServer(values, stored));
    const auth = values.socket
      ? undefined
      : authenticationFor(origin, stored.auth);
    const request = requester(origin, auth, { socketPath: values.socket });
    const send = (path, body) => request("/" + topic + path, body);
    if (topic === "doctor")
      result = {
        server: values.socket ?? origin,
        cliVersion: packageInfo.version,
        auth: authenticationStatus(auth, stored.auth),
        ...(await verifyConnection(origin, auth, values.socket)),
      };
    else if (topic === "describe") result = await request("/describe");
    else if (command === "agent" && operation === "init" && !extra.length) {
      const documents = await Promise.all(
        ["AGENTS.md", "MEMORY.md"].map(async (name) => ({
          name,
          body: (await send("/documents/" + name)).body,
        })),
      );
      result = initializeAgentWorkspace(argument, documents);
    } else if (
      command === "agent" &&
      ["read", "write"].includes(operation) &&
      ["AGENTS.md", "MEMORY.md"].includes(argument) &&
      !extra.length
    ) {
      const path = "/documents/" + argument;
      if (operation === "read") {
        const document = await send(path);
        if (values.json) result = document;
        else process.stdout.write(document.body);
      } else {
        if (!values.file)
          usage(
            `Use workspace ${topic} agent write NAME --file PATH (or - for stdin).`,
          );
        const body = readFileSync(
          values.file === "-" ? 0 : values.file,
          "utf8",
        );
        const version = values["base-version"] ?? (await send(path)).version;
        const saved = await send(path, { body, version });
        result = { name: saved.name, version: saved.version };
      }
    } else result = await module(send, values, args);
  }
  if (result !== undefined)
    console.log(
      format(
        result,
        values.json || topic === "describe" || topic === "knowledge",
      ),
    );
} catch (error) {
  const detail = {
    ...error.details,
    code: error.code ?? "CLI_ERROR",
    message: error.message,
  };
  console.error(process.stderr.isTTY ? detail.message : JSON.stringify(detail));
  process.exitCode = error.exit ?? 2;
}
