import { randomUUID } from "node:crypto";
import {
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
export function clientProfile(
  product,
  {
    usage,
    serverOrigin,
    authenticationFor,
    authenticationStatus,
    configureAuthentication,
    verifyConnection,
  },
  guidedConnection,
) {
  const command = product.toLowerCase(),
    prefix = product.toUpperCase();
  const configDirectory = join(
    process.env.XDG_CONFIG_HOME ??
      (process.platform === "win32" ? process.env.APPDATA : undefined) ??
      join(homedir(), ".config"),
    "personal-" + command,
  );
  const configPath = join(configDirectory, "cli.json");

  function config() {
    try {
      return JSON.parse(readFileSync(configPath, "utf8"));
    } catch (error) {
      if (error.code !== "ENOENT")
        usage(
          `Could not read the ${product} CLI config. Check your cli.json file.`,
        );
      return {};
    }
  }

  function save(value) {
    mkdirSync(configDirectory, { recursive: true, mode: 0o700 });
    const temp = join(configDirectory, randomUUID() + ".tmp");
    try {
      writeFileSync(temp, JSON.stringify(value, null, 2) + "\n", {
        mode: 0o600,
        flag: "wx",
      });
      renameSync(temp, configPath);
    } finally {
      rmSync(temp, { force: true });
    }
  }

  function clientId() {
    const stored = config();
    if (!stored.clientId) {
      stored.clientId = randomUUID();
      save(stored);
    }
    return stored.clientId;
  }

  function selectedServer(options, stored) {
    return (
      options.server ??
      process.env[prefix + "_SERVER"] ??
      stored.server ??
      process.env[prefix + "_AUTH_ORIGIN"]
    );
  }

  function configSummary(stored) {
    const { server, clientId, auth } = stored;
    const active =
      auth && auth.origin === server
        ? { ...auth, source: "config" }
        : undefined;
    return {
      server: server === undefined ? undefined : serverOrigin(server),
      clientId,
      auth: authenticationStatus(active, auth),
    };
  }

  function saveConnection(
    { origin, auth, replacement },
    { confirm = false } = {},
  ) {
    const next = config();
    next.server = origin;
    next.clientId ??= randomUUID();
    if (replacement) {
      const { type, headers } = replacement;
      next.auth = { origin, type, headers };
    }
    const result = {
      server: origin,
      clientId: next.clientId,
      auth: authenticationStatus(auth, next.auth),
    };
    if (confirm)
      result.message =
        auth?.source === "environment"
          ? `Connected to ${origin}. Settings saved. Environment credentials take precedence.`
          : `Connected to ${origin}. Settings saved.`;
    save(next);
    return result;
  }

  function initializeAgentWorkspace(path, documents) {
    const directory = resolve(path ?? ".");
    const created = [];
    const existing = [];
    mkdirSync(directory, { recursive: true });
    for (const { name, body } of documents) {
      try {
        writeFileSync(join(directory, name), body, {
          flag: "wx",
          mode: 0o600,
        });
        created.push(name);
      } catch (error) {
        if (error.code !== "EEXIST") throw error;
        existing.push(name);
      }
    }
    return { directory, created, existing };
  }

  async function configure(values, operation, argument, extra) {
    const stored = config();
    if (!operation) {
      return saveConnection(
        await guidedConnection(
          values.server,
          selectedServer(values, stored),
          stored.auth,
        ),
        { confirm: true },
      );
    } else if (operation === "show" && !argument) return configSummary(stored);
    else if (
      operation === "set" &&
      argument === "server" &&
      extra.length === 1
    ) {
      const origin = serverOrigin(extra[0]);
      const auth = authenticationFor(origin, stored.auth);
      await verifyConnection(origin, auth);
      return saveConnection({ origin, auth });
    } else if (
      operation === "auth" &&
      argument === "set" &&
      extra.length === 1
    ) {
      const replacement = await configureAuthentication(
        extra[0],
        selectedServer(values, stored),
      );
      const { origin } = replacement;
      const auth = authenticationFor(origin, replacement);
      await verifyConnection(origin, replacement);
      return saveConnection({ origin, auth, replacement }, { confirm: true });
    } else if (operation === "auth" && argument === "show" && !extra.length) {
      const server = selectedServer(values, stored);
      const auth = authenticationFor(
        server === undefined ? undefined : serverOrigin(server),
        stored.auth,
      );
      return authenticationStatus(auth, stored.auth);
    } else if (operation === "auth" && argument === "clear" && !extra.length) {
      if (stored.auth) {
        delete stored.auth;
        save(stored);
      }
      return {
        message:
          "Saved authentication cleared. Environment credentials are still honored.",
      };
    } else
      usage(
        `Run ${command} config to connect, or ${command} config --help for other options.`,
      );
  }
  return {
    configDirectory,
    config,
    clientId,
    selectedServer,
    configure,
    initializeAgentWorkspace,
  };
}
