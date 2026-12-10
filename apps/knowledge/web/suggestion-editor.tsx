import React, { useState } from "react";
import type { Action, Suggestion } from "../shared/model.ts";
import { upload } from "./client.ts";
type Names = Record<string, string>;
export const operationName: Record<Action["kind"], string> = {
  create: "新建笔记",
  title: "修改标题",
  body: "编辑正文",
  patch: "局部替换",
  inbox: "整理状态",
  attributes: "属性与关系",
  "branch.add": "添加归属",
  "branch.move": "移动归属",
  "branch.remove": "移除归属",
  "attachment.add": "添加附件",
  "attachment.remove": "移除附件",
  trash: "移入回收站",
  restore: "恢复笔记",
  revision: "恢复修订",
};
export function SuggestionEditor({
  s,
  names,
  assets,
  save,
  close,
  report,
}: {
  s: Suggestion;
  names: Names;
  assets: Names;
  save: (a: Action) => Promise<void>;
  close: () => void;
  report: (m: string) => void;
}) {
  const [a, set] = useState<Action>(s.action);
  const targets = Object.entries(names).filter(([id]) => id !== a.id);
  function parent(
    label: string,
    value: string | null,
    change: (v: string | null) => void,
  ) {
    return (
      <label>
        {label}
        <select
          value={value ?? ""}
          onChange={(e) => change(e.target.value || null)}
        >
          <option value="">根目录</option>
          {targets.map(([key, title]) => (
            <option key={key} value={key}>
              {title}
            </option>
          ))}
        </select>
      </label>
    );
  }
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        try {
          await save(a);
          close();
        } catch (err) {
          report((err as Error).message);
        }
      }}
    >
      {a.kind === "create" && (
        <>
          <label>
            建议标题
            <input
              required
              value={a.title}
              onChange={(e) => set({ ...a, title: e.target.value })}
            />
          </label>
          <label>
            建议正文
            <textarea
              value={a.body}
              onChange={(e) => set({ ...a, body: e.target.value })}
            />
          </label>
        </>
      )}
      {a.kind === "title" && (
        <label>
          建议标题
          <input
            required
            value={a.value}
            onChange={(e) => set({ ...a, value: e.target.value })}
          />
        </label>
      )}
      {a.kind === "body" && (
        <label>
          建议正文
          <textarea
            rows={6}
            value={a.value}
            onChange={(e) => set({ ...a, value: e.target.value })}
          />
        </label>
      )}
      {a.kind === "patch" && (
        <>
          <label>
            匹配原文
            <textarea
              required
              value={a.find}
              onChange={(e) => set({ ...a, find: e.target.value })}
            />
          </label>
          <label>
            替换为
            <textarea
              value={a.replace}
              onChange={(e) => set({ ...a, replace: e.target.value })}
            />
          </label>
        </>
      )}
      {"parent" in a &&
        parent("归属位置", a.parent, (v) => set({ ...a, parent: v }))}
      {a.kind === "branch.move" &&
        parent("从哪个位置移动", a.from, (v) => set({ ...a, from: v }))}
      {(a.kind === "branch.move" || a.kind === "branch.add") && (
        <label>
          同级顺序
          <input
            type="number"
            step="any"
            value={a.order ?? ""}
            onChange={(e) =>
              set({
                ...a,
                order: e.target.value ? Number(e.target.value) : undefined,
              })
            }
          />
        </label>
      )}
      {a.kind === "inbox" && (
        <label>
          <input
            type="checkbox"
            checked={a.value}
            onChange={(e) => set({ ...a, value: e.target.checked })}
          />
          待整理
        </label>
      )}
      {a.kind === "attributes" && (
        <>
          {a.value.map((attr, i) => (
            <fieldset key={i}>
              <legend>
                {attr.type === "relation" ? "笔记关系" : "标签 / 属性"}
              </legend>
              <label>
                名称
                <input
                  required
                  value={attr.name}
                  onChange={(e) =>
                    set({
                      ...a,
                      value: a.value.map((x, j) =>
                        j === i ? { ...x, name: e.target.value } : x,
                      ),
                    })
                  }
                />
              </label>
              {attr.type === "label" ? (
                <label>
                  值
                  <input
                    value={attr.value}
                    onChange={(e) =>
                      set({
                        ...a,
                        value: a.value.map((x, j) =>
                          j === i ? { ...attr, value: e.target.value } : x,
                        ),
                      })
                    }
                  />
                </label>
              ) : (
                <label>
                  指向
                  <select
                    value={attr.target}
                    onChange={(e) =>
                      set({
                        ...a,
                        value: a.value.map((x, j) =>
                          j === i ? { ...attr, target: e.target.value } : x,
                        ),
                      })
                    }
                  >
                    {targets.map(([key, title]) => (
                      <option key={key} value={key}>
                        {title}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <button
                type="button"
                onClick={() =>
                  set({ ...a, value: a.value.filter((_, j) => j !== i) })
                }
              >
                移除
              </button>
            </fieldset>
          ))}
          <button
            type="button"
            onClick={() =>
              set({
                ...a,
                value: [...a.value, { type: "label", name: "", value: "" }],
              })
            }
          >
            添加属性
          </button>
          <button
            type="button"
            disabled={!targets.length}
            onClick={() =>
              set({
                ...a,
                value: [
                  ...a.value,
                  { type: "relation", name: "", target: targets[0][0] },
                ],
              })
            }
          >
            添加关系
          </button>
        </>
      )}
      {a.kind === "attachment.add" && (
        <label>
          替换附件
          <input
            type="file"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (file)
                try {
                  set({ ...a, asset: await upload(file) });
                } catch (err) {
                  report((err as Error).message);
                }
            }}
          />
        </label>
      )}
      {a.kind === "attachment.remove" && (
        <label>
          选择附件
          <select
            value={a.asset}
            onChange={(e) => set({ ...a, asset: e.target.value })}
          >
            {s.before?.attachments.map((id) => (
              <option key={id} value={id}>
                {assets[id] ?? id}
              </option>
            ))}
          </select>
        </label>
      )}
      {a.kind === "revision" && (
        <label>
          修订号
          <input
            type="number"
            min={1}
            value={a.version}
            onChange={(e) => set({ ...a, version: Number(e.target.value) })}
          />
        </label>
      )}
      <div className="actions">
        <button className="primary">保存建议</button>
        <button type="button" onClick={close}>
          取消
        </button>
      </div>
    </form>
  );
}
