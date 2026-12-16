import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";

import { usage, CliError } from "./connection.js";
import { configDirectory, clientId } from "./profile.js";
function readEnvelope(file) {
  try {
    return JSON.parse(
      readFileSync(file && file !== "-" ? file : 0, "utf8").replace(
        /^\uFEFF/,
        "",
      ),
    );
  } catch {
    usage("Supply a valid JSON envelope through stdin or --file.");
  }
}

function readChangeJson(file, label) {
  let content;
  try {
    content = readFileSync(file && file !== "-" ? file : 0);
  } catch {
    usage("Could not read " + label + ".");
  }
  try {
    return JSON.parse(
      new TextDecoder("utf-8", { fatal: true }).decode(content),
    );
  } catch {
    usage(label + " must be valid UTF-8 JSON.");
  }
}

function readChangeContext(file) {
  if (file === undefined) return undefined;
  if (file === "-") usage("Save the workspace context to a JSON file.");
  const view = readChangeJson(file, "The workspace context");
  const { epoch, revision } = view.workspace ?? view;
  const { reviewRevision } = view;
  if (!epoch || !Number.isSafeInteger(revision))
    usage(
      "Use a JSON context with epoch and revision from workspace planner list or workspace planner context.",
    );
  return { epoch, revision, reviewRevision };
}

function saveRetryFile(id, payload) {
  const path = join(configDirectory, "retry-" + id + ".json");
  mkdirSync(configDirectory, { recursive: true, mode: 0o700 });
  writeFileSync(path, JSON.stringify(payload), { mode: 0o600, flag: "wx" });
  return path;
}

function route(path, params = {}) {
  const query = new URLSearchParams(
    Object.entries(params).filter(([, value]) => value !== undefined),
  );
  return path + (query.size ? "?" + query : "");
}

async function direct(send, payload) {
  const { epoch, revision } = await send("/workspace?limit=1");
  const commandId = randomUUID();
  const envelope = {
    clientId: clientId(),
    commandId,
    epoch,
    baseRevision: revision,
    payload,
  };
  try {
    return await send(
      payload.kind === "agentUndo" ? "/undo" : "/apply",
      envelope,
    );
  } catch (error) {
    if (error.code === "NETWORK") {
      const retryFile = saveRetryFile(commandId, envelope);
      error.details = { ...error.details, commandId, retryFile };
    }
    throw error;
  }
}

export async function planner(
  send,
  values,
  [command, operation, argument, ...extra],
) {
  let result;
  if (command === "changes" && !extra.length) {
    const root = "/changes";
    function observed(batchId) {
      if (!values.context)
        usage(
          "Pass --context with the saved changes list, changes show or pending content you read.",
        );
      const view = readChangeJson(values.context, "The review context");
      const epoch = view.epoch ?? view.workspace?.epoch;
      const revision = batchId
        ? view.file?.id === batchId
          ? view.draft?.revision
          : view.batches?.find((b) => b.id === batchId)?.revision
        : view.reviewRevision;
      if (!epoch || !Number.isSafeInteger(revision))
        usage(
          "The saved context must identify the observed review or batch revision.",
        );
      return { epoch, revision };
    }
    if (operation === "load") {
      if (
        values.file ? argument || values.context || values.replace : !argument
      )
        usage(
          "Use workspace planner changes load <intent.json|-> or retry with --file PATH.",
        );
      const payload = values.file
        ? readChangeJson(values.file, "The saved load request")
        : {
            id: randomUUID(),
            name: argument === "-" ? "stdin.json" : basename(argument),
            intent: readChangeJson(argument, "The change intent"),
            context: readChangeContext(values.context),
            replace: values.replace
              ? { id: values.replace, ...observed(values.replace) }
              : undefined,
          };
      try {
        result = await send(root + "/load", payload);
      } catch (error) {
        if (error.code !== "NETWORK") throw error;
        const retryFile = values.file ?? saveRetryFile(randomUUID(), payload);
        throw new CliError(
          "NETWORK",
          "The review might already be staged. Retry the same request with workspace planner changes load --file " +
            JSON.stringify(retryFile) +
            ".",
          5,
          { retryFile },
        );
      }
    } else if (operation === "list" && !argument) {
      result = await send(root);
    } else if (operation === "edit" && argument && values.file) {
      result = await send(
        root + "/content/" + encodeURIComponent(argument) + "/edit",
        {
          ...readChangeJson(values.file, "The field patch"),
          ...observed(),
        },
      );
    } else if (operation === "withdraw" && argument) {
      result = await send(
        root + "/content/" + encodeURIComponent(argument) + "/withdraw",
        {
          group: values.group,
          action:
            values.action === undefined ? undefined : Number(values.action),
          ...observed(),
        },
      );
    } else if (operation === "discard" && argument) {
      result = await send(
        root + "/" + encodeURIComponent(argument) + "/discard",
        observed(argument),
      );
    } else if (operation === "show") {
      result = await send(
        root + "/" + (argument ? encodeURIComponent(argument) : "pending"),
      );
    } else if (
      operation === "apply" &&
      !argument &&
      values.file &&
      !values.select &&
      !values.all
    ) {
      const preview = readEnvelope(values.file);
      result = await send(root + "/apply", preview.identity ?? preview);
    } else if (operation === "preview" && !argument && !values.file) {
      if (Boolean(values.select) === Boolean(values.all))
        usage("Use either --select ID[,ID...] or --all.");
      const staged = await send(root + "/pending");
      const identity = {
        clientId: clientId(),
        commandId: randomUUID(),
        epoch: staged.workspace.epoch,
        baseRevision: staged.workspace.revision,
        draftRevision: staged.draft.revision,
        selected: values.all
          ? staged.groups.map((g) => g.id)
          : values.select.split(",").map((id) => id.trim()),
      };
      result = await send(root + "/preview", identity);
    } else usage("Use workspace planner changes --help.");
  } else if (command === "overview" && !operation) {
    result = await send(
      route("/overview.md", {
        item: values.item,
        days: values.days,
        limit: values.limit,
      }),
    );
  } else if (command === "context" && operation && !argument) {
    result = await send(
      route("/context/" + encodeURIComponent(operation), {
        from: values.from,
        to: values.to,
        limit: values.limit,
        depth: values.depth,
        offset: values.offset,
      }),
    );
  } else if (command === "list" && !argument) {
    result = await send(
      route("/workspace", {
        scope: operation,
        limit: values.limit,
        offset: values.offset,
      }),
    );
  } else if (command === "search" && operation !== undefined && !argument) {
    result = await send(
      route("/search", {
        q: operation,
        scope: values.scope,
        offset: values.offset,
        type: values.type ?? "all",
        item: values.item,
        from: values.from,
        to: values.to,
      }),
    );
  } else if (command === "item" && operation && !argument) {
    result = await send(
      route("/items/" + encodeURIComponent(operation), {
        scope: values.scope,
      }),
    );
  } else if (
    command === "item" &&
    ["add", "done"].includes(operation) &&
    argument &&
    !extra.length
  ) {
    const action =
      operation === "add"
        ? {
            kind: "create",
            id: randomUUID(),
            title: argument,
            parentId: values.parent,
            attention: values.attention,
            plannedDate: values.planned,
            dueDate: values.due,
          }
        : { kind: "complete", id: argument };
    result = await direct(send, {
      kind: "agentBatch",
      summary: operation === "add" ? "CLI 新建事项" : "CLI 完成事项",
      actions: [action],
    });
  } else if (command === "review" && !argument) {
    if (
      values.full &&
      (values.limit !== undefined || values.offset !== undefined)
    )
      usage(
        "Use --full for the complete range or use --limit and --offset to page.",
      );
    result = await send(
      route("/review", {
        days: operation,
        from: values.from,
        to: values.to,
        item: values.item,
        limit: values.full ? undefined : (values.limit ?? "50"),
        offset: values.offset,
        full: values.full ? "true" : undefined,
      }),
    );
  } else if (
    command === "record" &&
    operation === "show" &&
    argument &&
    !extra.length
  ) {
    result = await send(
      route("/records/" + encodeURIComponent(argument), {
        scope: values.scope,
      }),
    );
  } else if (
    command === "record" &&
    ["archive", "unarchive"].includes(operation) &&
    argument &&
    !extra.length
  ) {
    const archived = operation === "archive";
    result = await direct(send, {
      kind: "agentBatch",
      summary: archived ? "封存记录" : "解除封存",
      actions: [
        {
          kind: "recordUpdate",
          id: argument,
          fields: { archived },
          base: { archived: !archived },
        },
      ],
    });
  } else if (command === "record" && operation === "list" && !argument) {
    result = await send(
      route("/records", {
        direct: values.direct ? "1" : undefined,
        scope: values.scope,
        item: values.item,
        from: values.from,
        to: values.to,
        limit: values.limit,
        offset: values.offset,
      }),
    );
  } else if (
    (command === "capture" && !argument) ||
    (command === "record" && operation === "add" && !extra.length)
  ) {
    const capture = command === "capture";
    const body = values.stdin
      ? readFileSync(0, "utf8").replace(/^\uFEFF/, "")
      : capture
        ? operation
        : argument;
    if (typeof body !== "string" || !body.trim())
      usage("Supply record text or --stdin.");
    const project = values.link
      ? await send(route("/items/resolve", { name: values.link }))
      : undefined;
    result = await direct(send, {
      kind: "agentBatch",
      summary: capture ? "CLI 记下原文" : "CLI 保存记录",
      actions: [
        {
          kind: "recordCreate",
          id: randomUUID(),
          body,
          triaged: !capture,
          remindOnHome: values["remind-on-home"],
          occurredOn: values.date ?? null,
          links: project ? [{ itemId: project.id, role: "related" }] : [],
        },
      ],
    });
  } else if (command === "activity" && !operation) {
    result = await send(route("/agent-activity", { offset: values.offset }));
  } else if (["preview", "apply", "undo"].includes(command) && !argument) {
    if (command === "undo" && operation && !values.file)
      result = await direct(send, {
        kind: "agentUndo",
        targetId: operation,
      });
    else if (!operation)
      result = await send("/" + command, readEnvelope(values.file));
    else usage("Use workspace planner " + command + " --help.");
  } else {
    usage("Unknown or incomplete command. Run workspace planner --help.");
  }
  return result;
}
