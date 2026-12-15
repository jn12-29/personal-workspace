import { SuggestionEditor, operationName } from "./suggestion-editor.tsx";
import React, { useEffect, useState } from "react";
import type { Suggestion } from "../shared/model.ts";
import { request, type Run, type Review } from "./client.ts";
import { Diff, useConfirm } from "./components.tsx";
function value(s: Suggestion, side: "before" | "after", data: Review) {
  const n = s[side];
  if (!n) return "";
  switch (s.action.kind) {
    case "body":
    case "patch":
      return n.body;
    case "create":
    case "revision":
      return n.title + "\n" + n.body;
    case "title":
      return n.title;
    case "attributes":
      return n.attributes
        .map(
          (a) =>
            a.name +
            " · " +
            (a.type === "label" ? a.value : (data.names[a.target] ?? a.target)),
        )
        .join("\n");
    case "trash":
    case "restore":
      return n.deleted ? "已回收" : "正常";
    case "inbox":
      return n.inbox ? "待整理" : "已整理";
    case "attachment.add":
    case "attachment.remove":
      return n.attachments.map((id) => data.assets[id] ?? id).join("\n");
    default:
      return n.branches
        .map(
          (b) =>
            (b.parent ? (data.names[b.parent] ?? b.parent) : "根目录") +
            " · " +
            b.order,
        )
        .join("\n");
  }
}
export function ReviewPane({
  rev,
  run,
  report,
}: {
  rev: number;
  run: Run;
  report: (s: string) => void;
}) {
  const confirm = useConfirm();
  const [busy, setBusy] = useState(false),
    [failed, fail] = useState(false),
    [attempt, retry] = useState(0);
  const [data, setData] = useState<Review>(),
    [selected, select] = useState<string[]>([]),
    [edit, setEdit] = useState(""),
    [rejected, setRejected] = useState(false);
  useEffect(() => {
    const c = new AbortController();
    fail(false);
    request<Review>("/changes", undefined, c.signal)
      .then((next) => {
        setData(next);
        select((ids) =>
          ids.filter((id) =>
            next.items.some(
              (s) =>
                s.id === id && s.status === (rejected ? "rejected" : "pending"),
            ),
          ),
        );
      })
      .catch((e) => {
        if (!c.signal.aborted) {
          fail(true);
          report(e.message);
        }
      });
    return () => c.abort();
  }, [rev, report, attempt, rejected]);
  if (failed)
    return <button onClick={() => retry((x) => x + 1)}>重新加载建议</button>;
  if (!data)
    return (
      <p role="status" className="delayed-status">
        正在加载建议…
      </p>
    );
  const list =
    data?.items.filter(
      (s) => s.status === (rejected ? "rejected" : "pending"),
    ) ?? [];
  async function decide(decision: string) {
    if (!data || busy) return;
    setBusy(true);
    try {
      const payload = { op: "decide", ids: selected, decision };
      const preview = await run(payload, true, data);
      const count = (preview.result as string[]).length;
      if (
        count > selected.length &&
        !(await confirm(
          "继续处理",
          "包含依赖后共 " + count + " 项，继续处理？",
        ))
      )
        return;
      await run(payload, false, data);
      select([]);
    } catch (e) {
      report((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <fieldset disabled={busy} aria-busy={busy}>
      <div className="actions">
        <button
          onClick={() => {
            setRejected(!rejected);
            select([]);
          }}
        >
          {rejected ? "查看待审" : "查看已拒绝"}
        </button>
        {!!list.length && (
          <button
            onClick={() =>
              select(
                selected.length === list.length ? [] : list.map((s) => s.id),
              )
            }
          >
            {selected.length === list.length ? "取消全选" : "全选"}
          </button>
        )}
      </div>
      {list.map((s) => (
        <section className="review-card" key={s.id}>
          <label>
            <input
              type="checkbox"
              checked={selected.includes(s.id)}
              onChange={(e) =>
                select(
                  e.target.checked
                    ? [...selected, s.id]
                    : selected.filter((x) => x !== s.id),
                )
              }
            />
            <strong>{s.after?.title ?? s.action.id}</strong>
          </label>
          <small>
            {operationName[s.action.kind]} · 批次 {s.batch.slice(0, 8)}{" "}
            {s.deps.length ? " · " + s.deps.length + " 项依赖" : ""}
          </small>
          {data?.conflicts[s.id] && <p role="alert">{data.conflicts[s.id]}</p>}
          <Diff
            before={value(s, "before", data!)}
            after={value(s, "after", data!)}
          />
          {!rejected &&
            (edit === s.id ? (
              <SuggestionEditor
                s={s}
                names={data!.names}
                assets={data!.assets}
                close={() => setEdit("")}
                report={report}
                save={async (action) => {
                  await run({ op: "edit", id: s.id, action }, false, data);
                }}
              />
            ) : (
              <button
                onClick={() => {
                  setEdit(s.id);
                }}
              >
                编辑建议
              </button>
            ))}
        </section>
      ))}
      {!list.length && <p>{rejected ? "没有已拒绝的建议" : "没有待审建议"}</p>}
      {!!selected.length && (
        <div className="actions">
          {rejected ? (
            <button onClick={() => decide("reopen")}>恢复建议</button>
          ) : (
            <>
              <button
                className="primary"

                onClick={() => decide("accept")}
              >
                接受所选
              </button>
              <button onClick={() => decide("reject")}>拒绝所选</button>
            </>
          )}
        </div>
      )}
    </fieldset>
  );
}
