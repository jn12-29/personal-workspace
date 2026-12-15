import { useConfirm } from "./components.tsx";
import { uuid } from "../../../packages/ui/uuid.ts";
import React, { useState } from "react";
import { type Detail, type Workspace, type Run, request } from "./client.ts";
import { MarkdownView } from "./markdown.tsx";
type Member = { id: string; parent: string | null; assets: string[] };
type Preview = {
  base: { epoch: string; revision: number };
  path: string;
  articles: {
    id: string;
    body: string;
    warnings: string[];
    assets: string[];
  }[];
};
export function Publish({
  w,
  d,
  run,
  report,
}: {
  w: Workspace;
  d: Detail;
  run: Run;
  report: (s: string, error?: boolean) => void;
}) {
  const confirm = useConfirm();
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState("article"),
    [topicId, setTopicId] = useState<string>(uuid()),
    [title, setTitle] = useState(d.note.title);
  const single = w.publications.find(
    (p) => p.kind === "article" && p.id === d.note.id,
  );
  const [members, setMembers] = useState<Member[]>(
      single?.members ?? [{ id: d.note.id, parent: null, assets: [] }],
    ),
    [preview, setPreview] = useState<Preview>(),
    [assetNames, setAssetNames] = useState<Record<string, Detail["assets"]>>({
      [d.note.id]: d.assets,
    });
  const linkField = React.useRef<HTMLInputElement>(null);
  const article = mode === "article",
    releaseId = article ? d.note.id : topicId,
    pub = w.publications.find((x) => x.id === releaseId);
  const publicLink =
    w.publicOrigin + "/" + (article ? "n" : "t") + "/" + releaseId;
  const notes = w.notes.filter((n) => !n.deleted);
  function choose(key: string) {
    const prior = w.publications.find((p) => p.id === key);
    setMode(key === "article" ? "article" : "topic");
    setTopicId(prior?.id ?? uuid());
    setTitle(prior?.title ?? d.note.title);
    const items = (key === "article" ? single : prior)?.members ?? [
      { id: d.note.id, parent: null, assets: [] },
    ];
    setMembers(items);
    setPreview(undefined);
    for (const m of items) void loadAssets(m.id);
  }
  async function loadAssets(id: string) {
    try {
      const data = await request<Detail>("/context?q=" + id);
      setAssetNames((prev) => ({ ...prev, [id]: data.assets }));
    } catch (e) {
      report((e as Error).message);
    }
  }
  async function submit(check: boolean) {
    const base = check ? w : preview?.base;
    if (!base || busy) return;
    setBusy(true);
    try {
      const p = { id: releaseId, kind: mode, title, members };
      const r = await run({ op: "publish", publication: p }, check, base);
      setPreview(
        check
          ? {
              ...(r.result as Preview),
              base: { epoch: base.epoch, revision: base.revision },
            }
          : undefined,
      );
    } catch (e) {
      setPreview(undefined);
      report((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <fieldset disabled={busy} aria-busy={busy}>
      <label>
        发布范围
        <select
          value={article ? "article" : pub ? topicId : "new"}
          onChange={(e) => choose(e.target.value)}
        >
          <option value="article">单篇笔记</option>
          <option value="new">新专题</option>
          {w.publications
            .filter((p) => p.kind === "topic")
            .map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
        </select>
      </label>
      {!article && (
        <label>
          专题名称
          <input
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              setPreview(undefined);
            }}
          />
        </label>
      )}
      <p>
        {pub
          ? (pub.members.some(
              (m) =>
                w.notes.find((n) => n.id === m.id)?.version !==
                pub.versions[m.id],
            )
              ? "有未发布的修改 · "
              : "已发布 · ") + new Date(pub.at).toLocaleString()
          : "尚未发布"}
      </p>
      {members.map((m) => (
        <fieldset key={m.id}>
          <legend>{notes.find((n) => n.id === m.id)?.title ?? m.id}</legend>
          {!article && (
            <>
              <label>
                目录上级
                <select
                  value={m.parent ?? ""}
                  onChange={(e) => {
                    setMembers(
                      members.map((x) =>
                        x.id === m.id
                          ? { ...x, parent: e.target.value || null }
                          : x,
                      ),
                    );
                    setPreview(undefined);
                  }}
                >
                  <option value="">专题根目录</option>
                  {members
                    .slice(0, members.indexOf(m))
                    .filter((x) =>
                      notes
                        .find((n) => n.id === m.id)
                        ?.branches.some((b) => b.parent === x.id),
                    )
                    .map((x) => (
                      <option key={x.id} value={x.id}>
                        {notes.find((n) => n.id === x.id)?.title}
                      </option>
                    ))}
                </select>
              </label>
              <button
                onClick={() => {
                  setMembers(
                    members
                      .filter((x) => x.id !== m.id)
                      .map((x) =>
                        x.parent === m.id ? { ...x, parent: null } : x,
                      ),
                  );
                  setPreview(undefined);
                }}
              >
                移出专题
              </button>
            </>
          )}
          {assetNames[m.id]?.map((a) => (
            <label key={a.id}>
              <input
                type="checkbox"
                checked={m.assets.includes(a.id)}
                onChange={(e) => {
                  setMembers(
                    members.map((x) =>
                      x.id !== m.id
                        ? x
                        : {
                            ...x,
                            assets: e.target.checked
                              ? [...x.assets, a.id]
                              : x.assets.filter((id) => id !== a.id),
                          },
                    ),
                  );
                  setPreview(undefined);
                }}
              />
              公开附件 · {a.name}
            </label>
          ))}
        </fieldset>
      ))}
      {!article && (
        <select
          aria-label="加入专题"
          value=""
          onChange={(e) => {
            const id = e.target.value;
            setMembers([
              ...members,
              {
                id,
                parent:
                  notes
                    .find((n) => n.id === id)
                    ?.branches.find((b) =>
                      members.some((m) => m.id === b.parent),
                    )?.parent ?? null,
                assets: [],
              },
            ]);
            void loadAssets(id);
            setPreview(undefined);
          }}
        >
          <option value="">选择笔记加入专题</option>
          {notes
            .filter((n) => !members.some((m) => m.id === n.id))
            .map((n) => (
              <option key={n.id} value={n.id}>
                {n.title}
              </option>
            ))}
        </select>
      )}
      {preview && (
        <section>
          <h3>读者预览</h3>
          {preview.articles.map((a) => (
            <article key={a.id}>
              {a.warnings.length > 0 && (
                <p role="status">已隐藏 {a.warnings.length} 处私有引用或嵌入</p>
              )}
              <MarkdownView body={a.body} />
            </article>
          ))}
        </section>
      )}
      <div className="actions">
        {!preview ? (
          <button
            disabled={!title.trim() || !members.length}
            onClick={() => submit(true)}
          >
            {busy ? "正在预览…" : "预览发布"}
          </button>
        ) : (
          <button className="primary" onClick={() => submit(false)}>
            {busy ? "正在发布…" : pub ? "更新发布" : "确认发布"}
          </button>
        )}
      </div>
      {pub && (
        <div className="actions">
          <input
            ref={linkField}
            aria-label="公开链接"
            readOnly
            value={publicLink}
          />
          <a href={publicLink} target="_blank" rel="noreferrer">
            打开公开页面
          </a>
          <button
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(publicLink);
                report("已复制公开链接", false);
              } catch {
                linkField.current?.select();
                report("已选中链接，可手动复制", false);
              }
            }}
          >
            复制链接
          </button>
          <button
            onClick={async () => {
              if (
                !(await confirm(
                  "确认撤回",
                  "撤回后，读者将无法通过此链接查看这个版本。",
                ))
              )
                return;
              setBusy(true);
              run({ op: "withdraw", id: releaseId })
                .then(() => setPreview(undefined))
                .catch((e) => report(e.message))
                .finally(() => setBusy(false));
            }}
          >
            撤回发布
          </button>
        </div>
      )}
    </fieldset>
  );
}
