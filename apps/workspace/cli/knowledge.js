import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";

import { usage } from "./connection.js";
import { configDirectory } from "./profile.js";
export async function knowledge(
  send,
  values,
  [command, operation, argument, ...extra],
) {
  let result;
  const jsonFile = () =>
    JSON.parse(
      readFileSync(
        values.file && values.file !== "-" ? values.file : 0,
        "utf8",
      ),
    );
  const md = () =>
    readFileSync(values.file && values.file !== "-" ? values.file : 0, "utf8");
  const read = (q = "") =>
    send(
      "/context?" + new URLSearchParams({ q, scope: values.scope ?? "formal" }),
    );
  const write = async (payload, preview = false) => {
    const observed = values.context
      ? JSON.parse(readFileSync(values.context, "utf8"))
      : await send("/workspace?limit=1");
    const envelope = {
      epoch: observed.epoch,
      baseRevision: observed.revision,
      commandId: randomUUID(),
      payload,
    };
    try {
      return await send(preview ? "/preview" : "/apply", envelope);
    } catch (e) {
      if (e.code === "NETWORK") {
        mkdirSync(configDirectory, { recursive: true, mode: 0o700 });
        const path = join(configDirectory, envelope.commandId + ".json");
        writeFileSync(path, JSON.stringify(envelope), { mode: 0o600 });
        e.details = { ...e.details, retryFile: path };
      }
      throw e;
    }
  };
  const resolveId = async (key) => {
    if (!key || /^[a-f0-9-]{36}$/i.test(key)) return key;
    const view = await send(
      "/context?" +
        new URLSearchParams({
          q: key,
          scope: values.pending ? "pending" : "formal",
        }),
    );
    return view.note.id;
  };
  const act = async (action) => {
    const resolved = { ...action, id: await resolveId(action.id) };
    for (const key of ["from", "parent"])
      if (resolved[key]) resolved[key] = await resolveId(resolved[key]);
    return write(
      values.pending
        ? { op: "submit", batch: randomUUID(), actions: [resolved] }
        : { op: "apply", actions: [resolved] },
    );
  };
  const parent = (v) => (!v || v === "root" ? null : v);

  if (command === "overview") result = await send("/overview.md");
  else if (command === "tree" || command === "history")
    result = await send(
      command === "tree"
        ? "/workspace?scope=" + encodeURIComponent(values.scope ?? "formal")
        : "/history",
    );
  else if (command === "search")
    result = await send(
      "/search?" +
        new URLSearchParams({
          q: operation ?? "",
          scope: values.scope ?? "formal",
        }),
    );
  else if (command === "context") result = await read(operation);
  else if (
    command === "capture" ||
    command === "import" ||
    (command === "note" && operation === "create")
  )
    result = await act({
      kind: "create",
      id: randomUUID(),
      title: command === "note" ? argument : operation,
      body: values.file ? md() : "",
      parent: parent(values.parent),
      inbox: command === "capture",
    });
  else if (command === "export") {
    const { note } = await read(operation);
    writeFileSync(values.out, note.body, { flag: "wx" });
    result = { file: values.out };
  } else if (command === "note") {
    const fields =
      operation === "title"
        ? { value: extra[0] }
        : operation === "body"
          ? { value: md() }
          : operation === "patch"
            ? jsonFile()
            : operation === "revision"
              ? { version: Number(extra[0]) }
              : {};
    result = await act({ kind: operation, id: argument, ...fields });
  } else if (command === "branch") {
    const [from, to] = extra;
    result = await act({
      kind: "branch." + operation,
      id: argument,
      parent: parent(operation === "move" ? to : from),
      ...(operation === "move" ? { from: parent(from) } : {}),
      ...(values.order ? { order: Number(values.order) } : {}),
    });
  } else if (command === "relation" && operation === "set")
    result = await act({
      kind: "attributes",
      id: argument,
      value: jsonFile(),
    });
  else if (command === "attachment" && operation === "upload") {
    const asset = randomUUID();
    await send("/upload", {
      id: asset,
      name: basename(values.file),
      type: values.type ?? "application/octet-stream",
      base64: readFileSync(values.file).toString("base64"),
    });
    result = await act({ kind: "attachment.add", id: argument, asset });
  } else if (command === "attachment" && operation === "download") {
    const f = await send("/download/" + argument);
    writeFileSync(values.out, Buffer.from(f.base64, "base64"), {
      flag: "wx",
    });
    result = { file: values.out };
  } else if (command === "changes") {
    if (operation === "show") result = await send("/changes");
    else if (operation === "revise")
      result = await write({ ...jsonFile(), op: "revise" });
    else if (operation === "load") {
      const file = jsonFile();
      result = await write({
        op: "submit",
        batch: file.batch ?? randomUUID(),
        actions: file.actions,
      });
    } else if (operation === "edit")
      result = await write({ op: "edit", id: argument, action: jsonFile() });
    else if (operation === "withdraw") {
      const { items } = await send("/changes");
      result = await write({
        op: "decide",
        decision: "reject",
        ids: items
          .filter((s) => s.batch === argument && s.status === "pending")
          .map((s) => s.id),
      });
    } else
      result = await write({
        op: "decide",
        decision: operation,
        ids: [argument, ...extra],
      });
  } else if (command === "undo")
    result = await write({ op: "undo", id: operation });
  else if (command === "apply" || command === "preview")
    result = await send("/" + command, jsonFile());
  else if (command === "publish") {
    if (operation === "status")
      result = (await send("/workspace")).publications;
    else if (operation === "withdraw")
      result = await write({ op: "withdraw", id: argument });
    else if (["preview", "update"].includes(operation))
      result = await write(
        { op: "publish", publication: jsonFile() },
        operation === "preview",
      );
    else usage("Use workspace knowledge publish --help.");
  } else usage("Unknown command. Run workspace knowledge --help.");
  return result;
}
