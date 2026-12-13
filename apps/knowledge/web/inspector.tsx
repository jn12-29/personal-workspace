import React, { useEffect, useState } from "react";
import type { Note } from "../shared/model.ts";
import { type Workspace, type Apply, type Detail, request } from "./client.ts";
import { Diff } from "./components.tsx";
export function Inspector({
  d,
  w,
  apply,
  open,
  report,
}: {
  d: Detail;
  w: Workspace;
  apply: Apply;
  open: (id: string) => void;
  report: (s: string) => void;
}) {
  const [tab, setTab] = useState("属性"),
    [name, setName] = useState(""),
    [value, setValue] = useState(""),
    [type, setType] = useState("label"),
    [parent, setParent] = useState(""),
    [source, setSource] = useState(d.note.branches[0]?.parent ?? ""),
    [revision, setRevision] = useState<Note>();
  const n = d.note,
    others = w.notes.filter((x) => !x.deleted && x.id !== n.id);
  useEffect(() => {
    setRevision(undefined);
    setSource(n.branches[0]?.parent ?? "");
  }, [n.id, n.version]);
  const taken = n.branches.some((b) => (b.parent ?? "") === parent);
  const run = (...args: Parameters<Apply>) =>
    apply(...args).catch((e) => report(e.message));
  const title = (id: string) => w.notes.find((x) => x.id === id)?.title ?? id;
  const links = [
    ...new Set([
      ...d.targets,
      ...d.related.map((x) => x.id),
      ...d.backlinks.map((x) => x.id),
      ...n.attributes.flatMap((x) => (x.type === "relation" ? [x.target] : [])),
    ]),
  ];
  return (
    <aside className="inspector">
      <div className="subtabs">
        {["属性", "关系", "历史"].map((t) => (
          <button key={t} aria-pressed={t === tab} onClick={() => setTab(t)}>
            {t}
          </button>
        ))}
      </div>
      {tab === "属性" ? (
        <>
          <h3>归属位置</h3>
          {d.paths.map((p) => (
            <p className="path" key={p}>
              {p}
            </p>
          ))}
          {n.branches.length > 1 && (
            <label>
              当前归属
              <select
                value={source}
                onChange={(e) => setSource(e.target.value)}
              >
                {n.branches.map((b) => (
                  <option key={b.parent ?? ""} value={b.parent ?? ""}>
                    {b.parent ? title(b.parent) : "根目录"}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            目标位置
            <select value={parent} onChange={(e) => setParent(e.target.value)}>
              <option value="">根目录</option>
              {others.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.title}
                </option>
              ))}
            </select>
          </label>
          <div className="actions">
            <button
              disabled={taken}
              onClick={() =>
                run(
                  [{ kind: "branch.add", id: n.id, parent: parent || null }],
                  d,
                )
              }
            >
              添加归属
            </button>
            <button
              disabled={taken}
              onClick={() =>
                run(
                  [
                    {
                      kind: "branch.move",
                      id: n.id,
                      from: source || null,
                      parent: parent || null,
                    },
                  ],
                  d,
                )
              }
            >
              移动
            </button>
            {n.branches.length > 1 && (
              <button
                onClick={() =>
                  run(
                    [
                      {
                        kind: "branch.remove",
                        id: n.id,
                        parent: source || null,
                      },
                    ],
                    d,
                  )
                }
              >
                移除归属
              </button>
            )}
          </div>
          <h3>标签与属性</h3>
          {n.attributes.map((a, i) => (
            <p key={i}>
              {a.name} · {a.type === "label" ? a.value : title(a.target)}{" "}
              <button
                aria-label={"移除 " + a.name}
                onClick={() =>
                  run(
                    [
                      {
                        kind: "attributes",
                        id: n.id,
                        value: n.attributes.filter((_, j) => i !== j),
                      },
                    ],
                    d,
                  )
                }
              >
                ×
              </button>
            </p>
          ))}
          <label>
            类型
            <select
              value={type}
              onChange={(e) => {
                setType(e.target.value);
                setValue("");
              }}
            >
              <option value="label">标签 / 属性</option>
              <option value="relation">笔记关系</option>
            </select>
          </label>
          <label>
            名称
            <input value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <label>
            {type === "label" ? "属性值" : "关联笔记"}
            {type === "label" ? (
              <input value={value} onChange={(e) => setValue(e.target.value)} />
            ) : (
              <select value={value} onChange={(e) => setValue(e.target.value)}>
                <option value="">选择笔记</option>
                {others.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.title}
                  </option>
                ))}
              </select>
            )}
          </label>
          <button
            disabled={!name.trim() || (type === "relation" && !value)}
            onClick={async () => {
              try {
                await apply(
                  [
                    {
                      kind: "attributes",
                      id: n.id,
                      value: [
                        ...n.attributes,
                        type === "label"
                          ? { type: "label", name, value }
                          : { type: "relation", name, target: value },
                      ],
                    },
                  ],
                  d,
                );
                setName("");
                setValue("");
              } catch (e) {
                report((e as Error).message);
              }
            }}
          >
            添加属性
          </button>
          <label>
            <input
              type="checkbox"
              checked={n.inbox}
              onChange={(e) =>
                run([{ kind: "inbox", id: n.id, value: e.target.checked }], d)
              }
            />
            待整理
          </label>
        </>
      ) : tab === "关系" ? (
        <>
          <h3>局部关系图</h3>
          {links.length > 0 ? (
            <div className="graph">
              <strong>{n.title}</strong>
              <ul>
                {links.map((id) => (
                  <li key={id}>
                    <button onClick={() => open(id)}>{title(id)}</button>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p>暂无关联</p>
          )}
          {(
            [
              ["正文引用", d.targets.map((id) => ({ id, title: title(id) }))],
              ["反向链接", d.backlinks],
              ["指向本篇的关系", d.related],
              ["子笔记", d.children],
            ] as const
          ).map(([label, items]) => (
            <section key={label}>
              <h3>{label}</h3>
              {items.length ? (
                items.map((x) => (
                  <button key={x.id} onClick={() => open(x.id)}>
                    {x.title}
                  </button>
                ))
              ) : (
                <small>无</small>
              )}
            </section>
          ))}
        </>
      ) : (
        <>
          <h3>笔记修订</h3>
          {d.revisions.map((v) => (
            <button
              key={v}
              onClick={() =>
                request<Note>("/revisions/" + n.id + "/" + v)
                  .then(setRevision)
                  .catch((e) => report(e.message))
              }
            >
              v{v}
              {v === n.version ? " · 当前" : ""}
            </button>
          ))}
          {revision && (
            <>
              <h3>v{revision.version} 与当前内容</h3>
              <Diff
                before={revision.title + "\n" + revision.body}
                after={n.title + "\n" + n.body}
              />
              <button
                disabled={revision.version === n.version}
                onClick={() =>
                  run(
                    [{ kind: "revision", id: n.id, version: revision.version }],
                    d,
                  )
                }
              >
                恢复此版本
              </button>
            </>
          )}
        </>
      )}
    </aside>
  );
}
