import { useSearch } from "../../../packages/ui/search.ts";
import { useListMotion } from "../../../packages/ui/list-motion.ts";
import { useSort, rearrange } from "../../../packages/ui/sort.ts";
import { uuid } from "../../../packages/ui/uuid.ts";
import { useMemo, useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  BookOpen,
  Search,
  Plus,
  PanelLeft,
  PanelRight,
  Layers,
  Inbox,
  History,
  Settings as Gear,
  Trash2,
  GitPullRequest,
  FileText,
  Pencil,
  Globe,
  FolderOpen,
  X,
  Menu,
} from "lucide-react";
import {
  type Workspace,
  type Detail,
  type Revision,
  type Row,
  type Result,
  type Apply,
  type Run,
  request,
} from "./client.ts";
import { Tree } from "./tree.tsx";
import { Modal, Confirmations, useConfirm } from "./components.tsx";
import { Notice } from "../../../packages/ui/notice.tsx";
import { Editor, draftKey } from "./editor.tsx";
import { Inspector } from "./inspector.tsx";
import { MarkdownView } from "./markdown.tsx";
import { Publish } from "./publish.tsx";
import { Settings } from "./settings.tsx";
import { ReviewPane } from "./review.tsx";

function Count({ value }: { value?: number }) {
  return value ? (
    <small className="motion-number" key={value}>
      {value}
    </small>
  ) : null;
}
type HistoryRow = {
  id: string;
  version: number;
  notes: { id: string; title: string }[];
};
interface Host {
  settings: boolean;
  openSettings: () => void;
  workspaceSettings: () => void;
  id: string;
  active: boolean;
  visible: boolean;
  parent?: string | null;
  edit: boolean;
  sidebar: HTMLElement | null;
  reveal: () => void;
  hideSidebar: () => void;
  open: (id: string, edit: boolean) => void;
  changed: (w: Workspace) => void;
}
export function App({ host }: { host?: Host }) {
  return (
    <Confirmations>
      <Knowledge host={host} />
    </Confirmations>
  );
}
function Knowledge({ host }: { host?: Host }) {
  const confirm = useConfirm();
  const [standaloneSettings, setSettings] = useState(
    location.hash === "#settings",
  );
  const settings = host?.settings ?? standaloneSettings;
  function openSettings() {
    setSide(false);
    if (host) host.openSettings();
    else location.hash = "settings";
  }
  function closeSettings() {
    if (host) {
      host.open("", false);
      return;
    }
    window.history.pushState(null, "", location.pathname);
    setSettings(false);
  }
  const [w, setW] = useState<Workspace>(),
    [id, setId] = useState(host?.id ?? location.pathname.split("/n/")[1] ?? ""),
    [d, setD] = useState<Detail>();
  const [tabs, setTabs] = useState<string[]>([]),
    [editing, setEditing] = useState(host?.edit ? id : ""),
    [side, setSide] = useState(false),
    [inspect, setInspect] = useState(false);
  const [modal, setModal] = useState(""),
    [createTitle, setCreateTitle] = useState(""),
    [createParent, setCreateParent] = useState(""),
    [inbox, setInbox] = useState(false);
  const [query, setQuery] = useState(""),
    [composing, setComposing] = useState(false),
    [message, setMessage] = useState<{
      text: string;
      error: boolean;
      key: number;
    }>(),
    [loadAttempt, tryLoad] = useState(0),
    [loadError, failed] = useState(""),
    [syncError, syncFailed] = useState(""),
    [opening, setOpening] = useState(""),
    [attempt, retry] = useState(0),
    [creating, setCreating] = useState(false),
    [undo, setUndo] = useState(""),
    [history, setHistory] = useState<HistoryRow[]>();
  const tabStrip = useListMotion(tabs, true);
  const tabSort = useSort(
    (move) => setTabs((list) => rearrange(list, move, (key) => key)),
    true,
  );
  const createRequest = useRef(0);
  const report = useCallback((text: string, error = true) => {
    if (text) setUndo("");
    setMessage(text ? { text, error, key: performance.now() } : undefined);
  }, []);
  const searchBox = useRef<HTMLInputElement>(null);
  const keyword = query.trim();
  const generation = useRef(0);
  const refresh = useCallback(async () => {
    const current = ++generation.current;
    const data = await request<Workspace>("/workspace");
    if (current !== generation.current) return data;
    failed("");
    syncFailed("");
    setW(data);
    host?.changed(data);
    return data;
  }, []);
  function activate(key: string, edit = false) {
    if (host) {
      setModal("");
      host.hideSidebar();
      setSide(false);
      if (key === id && !host.settings) {
        if (edit) setEditing(key);
      } else host.open(key, edit);
      return;
    }
    setSettings(false);
    setId(key);
    if (edit || key !== id) setEditing(edit ? key : "");
    setSide(false);
    setModal("");
    setTabs((t) => (key && !t.includes(key) ? [...t, key] : t));
    if (location.hash || location.pathname !== (key ? "/n/" + key : "/"))
      window.history.pushState(null, "", key ? "/n/" + key : "/");
  }
  useEffect(() => {
    if (host && !host.visible) return;
    let current = true;
    failed("");
    refresh()
      .then((data) => {
        if (!current || host || location.hash) return;
        const start = id || data.notes.find((n) => !n.deleted)?.id;
        if (start) activate(start);
      })
      .catch((e) => {
        if (current) {
          if (w) syncFailed(e.message);
          else failed(e.message);
        }
      });
    if (host)
      return () => {
        current = false;
      };
    const pop = () => {
      setSettings(location.hash === "#settings");
      const key = location.pathname.split("/n/")[1] ?? "";
      setId(key);
      setEditing("");
      setTabs((t) => (key && !t.includes(key) ? [...t, key] : t));
    };
    window.addEventListener("popstate", pop);
    const hash = () => setSettings(location.hash === "#settings");
    window.addEventListener("hashchange", hash);
    return () => {
      current = false;
      window.removeEventListener("popstate", pop);
      window.removeEventListener("hashchange", hash);
    };
  }, [refresh, host?.visible, host?.active, loadAttempt]);
  useEffect(() => {
    if (!id || !w || settings) return;
    setOpening("");
    const c = new AbortController();
    request<Detail>("/context?q=" + encodeURIComponent(id), undefined, c.signal)
      .then(setD)
      .catch((e) => {
        if (!c.signal.aborted) setOpening(e.message);
      });
    return () => c.abort();
  }, [id, w?.epoch, w?.revision, settings, attempt]);
  const {
    results: hits,
    pending: searching,
    failure: searchFailure,
    retry: repeatSearch,
    submit,
  } = useSearch(
    query,
    composing,
    (keyword, signal) =>
      request<Row[]>(
        "/search?q=" + encodeURIComponent(keyword),
        undefined,
        signal,
      ),
    (row) => activate(row.id),
    w?.epoch + ":" + w?.revision,
  );
  useEffect(() => {
    if (modal !== "操作历史") return;
    const c = new AbortController();
    setHistory(undefined);
    request<HistoryRow[]>("/history", undefined, c.signal)
      .then(setHistory)
      .catch((e) => {
        if (!c.signal.aborted) report(e.message);
      });
    return () => c.abort();
  }, [modal, w, report]);
  const run: Run = async (payload, preview = false, base?: Revision) => {
    const observed = base ?? w;
    if (!observed) throw Error("工作区正在加载");
    const envelope = {
      epoch: observed.epoch,
      baseRevision: observed.revision,
      commandId: uuid(),
      payload,
    };
    const send = () =>
      request<Result>(preview ? "/preview" : "/apply", envelope);
    const result = await send()
      .catch((e) => {
        if (e instanceof TypeError) return send();
        throw e;
      })
      .catch(async (e) => {
        await refresh();
        throw e;
      });
    if (!preview) {
      setUndo(result.undoId ?? "");
      setMessage({
        text:
          (payload as { op: string }).op === "undo" ? "已撤销" : "已保存更改",
        error: false,
        key: performance.now(),
      });
      await refresh().catch((e) => syncFailed(e.message));
    }
    return result;
  };
  const apply: Apply = (actions, base) =>
    run({ op: "apply", actions }, false, base);
  function create(parent = "") {
    setCreateTitle("");
    setCreateParent(parent);
    setInbox(false);
    report("");
    host?.hideSidebar();
    setModal("新建笔记");
    setSide(false);
  }
  useEffect(() => {
    if (host && !host.active) return;
    const keys = (e: KeyboardEvent) => {
      if (
        e.defaultPrevented ||
        e.isComposing ||
        e.keyCode === 229 ||
        document.querySelector("dialog[open]")
      )
        return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (host) host.reveal();
        else setSide(true);
        requestAnimationFrame(() => searchBox.current?.select());
      }
      if (
        e.key === "n" &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey &&
        !(e.target as HTMLElement).closest(
          "input,textarea,[contenteditable=true]",
        )
      ) {
        e.preventDefault();
        create();
      }
      if (e.key === "Escape") {
        if (side) setSide(false);
        else setInspect(false);
      }
      if (
        (e.metaKey || e.ctrlKey) &&
        e.key === "z" &&
        undo &&
        !(e.target as HTMLElement).closest(
          "input,textarea,[contenteditable=true]",
        )
      ) {
        e.preventDefault();
        setUndo("");
        run({ op: "undo", id: undo }).catch((e) => report(e.message));
      }
    };
    document.addEventListener("keydown", keys);
    return () => document.removeEventListener("keydown", keys);
  });
  const detail = d?.note.id === id ? d : undefined;
  const hasDraft = useMemo(
    () =>
      detail && !editing && sessionStorage.getItem(draftKey(detail)) !== null,
    [detail, editing],
  );
  const refreshError =
    syncError || opening ? (
      <p role="alert">
        未能加载最新内容。{syncError || opening}{" "}
        <button
          onClick={() => {
            if (syncError) void refresh().catch((e) => syncFailed(e.message));
            else retry((x) => x + 1);
          }}
        >
          重试
        </button>
      </p>
    ) : null;
  const selectedParent =
    host && detail?.note.branches.find((b) => b.parent === host.parent);
  const active = w?.notes.filter((n) => !n.deleted) ?? [];
  function nav(name: string) {
    report("");
    host?.hideSidebar();
    setModal(name);
    setSide(false);
  }
  function closeTab(key: string) {
    const left = tabs.filter((t) => t !== key);
    setTabs(left);
    if (id === key) activate(left.at(-1) ?? "");
  }
  const breadcrumb = detail && (
    <div className="breadcrumb">
      <FolderOpen size={15} />
      知识库 <span>/</span>{" "}
      {selectedParent
        ? (active.find((n) => n.id === selectedParent.parent)?.title ??
          "根目录")
        : detail.paths[0]?.split("/").slice(1, -1).join(" / ") || "根目录"}
    </div>
  );
  const sidebar = (
    <aside className="sidebar">
      {!host && (
        <header className="brand">
          <span className="brand-mark">
            <BookOpen />
          </span>
          <strong>Personal Knowledge</strong>
        </header>
      )}
      <div className="search">
        <Search size={17} />
        <input
          ref={searchBox}
          aria-label="搜索知识库"
          placeholder="搜索知识库"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onCompositionStart={() => setComposing(true)}
          onCompositionEnd={() => setComposing(false)}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing || e.keyCode === 229) return;
            if (e.key === "Escape" && query) {
              e.preventDefault();
              setQuery("");
              return;
            }
            if (e.key === "Enter") {
              e.preventDefault();
              submit(e.currentTarget);
            }
          }}
        />
        {query ? (
          <button
            className="icon"
            aria-label="清空搜索"
            onClick={() => {
              setQuery("");
              searchBox.current?.focus();
            }}
          >
            <X />
          </button>
        ) : (
          <kbd>{navigator.platform.startsWith("Mac") ? "⌘" : "Ctrl"} K</kbd>
        )}
      </div>
      <button className="new-note primary" onClick={() => create()}>
        <Plus />
        新建笔记
      </button>
      <nav>
        {(
          [
            ["待整理", Inbox],
            ["变更审阅", GitPullRequest],
            ["操作历史", History],
            ["发布管理", Globe],
          ] as const
        ).map(([label, Icon]) => (
          <button key={label} onClick={() => nav(label)}>
            <Icon />
            {label}
            {label === "待整理" && (
              <Count value={active.filter((x) => x.inbox).length} />
            )}
            {label === "变更审阅" && <Count value={w?.pending} />}
          </button>
        ))}
      </nav>
      <div className="tree-head">
        <span>
          <Layers />
          {keyword ? "搜索结果" : "知识树"}
        </span>
        <Count value={keyword ? hits?.length : active.length} />
      </div>
      <div
        className="tree-scroll"
        aria-busy={!!keyword && searching && !searchFailure}
      >
        {keyword ? (
          searchFailure ? (
            <p role="alert">
              {searchFailure}
              <button onClick={repeatSearch}>重试</button>
            </p>
          ) : !hits || (searching && !hits.length) ? (
            <p className="delayed-status" role="status">
              搜索中…
            </p>
          ) : hits.length ? (
            hits.map((h) => (
              <button
                className="hit"
                key={h.id}
                disabled={searching}
                onClick={() => activate(h.id)}
              >
                <FileText />
                {h.title}
              </button>
            ))
          ) : (
            <p>没有匹配的笔记</p>
          )
        ) : (
          <Tree
            rows={active}
            active={settings ? "" : id}
            open={activate}
            apply={apply}
            report={report}
          />
        )}
      </div>
      <footer>
        <button onClick={() => nav("回收站")}>
          <Trash2 />
          回收站
        </button>
        <button
          aria-current={settings ? "page" : undefined}
          onClick={openSettings}
        >
          <Gear />
          设置
        </button>
      </footer>
    </aside>
  );
  const listed =
    modal === "回收站"
      ? w?.notes.filter((n) => n.deleted)
      : active.filter((n) => n.inbox);
  return (
    <div
      className={
        "shell " +
        (side ? "nav-open " : "") +
        (inspect && detail ? "show-inspector" : "")
      }
    >
      {!host && (
        <button
          inert={!side}
          className="scrim"
          aria-label="关闭导航"
          onClick={() => setSide(false)}
        />
      )}
      {host ? host.sidebar && createPortal(sidebar, host.sidebar) : sidebar}
      <main className="main">
        <div className="tabbar">
          {!host && (
            <button
              className="mobile-nav icon"
              aria-label="打开导航"
              onClick={() => setSide(true)}
            >
              <Menu />
            </button>
          )}
          {!host && (
            <div ref={tabStrip} className="tabs">
              {tabs.map((key) => (
                <div
                  className={!settings && key === id ? "tab current" : "tab"}
                  key={key}
                  {...tabSort.row(key)}
                >
                  <button
                    {...(tabs.length > 1 ? tabSort.handle(tabs, key) : {})}
                    title={
                      tabs.length > 1 ? "拖动排序，Alt + ← → 移动" : undefined
                    }
                    onClick={() => activate(key)}
                  >
                    <FileText />
                    {w?.notes.find((n) => n.id === key)?.title ?? "笔记"}
                  </button>
                  <button
                    className="icon"
                    aria-label="关闭标签页"
                    onClick={() => closeTab(key)}
                  >
                    <X />
                  </button>
                </div>
              ))}
            </div>
          )}
          {host && !settings && breadcrumb}
          {settings && (
            <button className="return-note" onClick={closeSettings}>
              <BookOpen />
              返回知识库
            </button>
          )}
          {!settings && detail && (
            <button
              aria-label="属性关系与历史"
              aria-expanded={inspect}
              className="icon"
              onClick={() => setInspect(!inspect)}
            >
              <PanelRight />
            </button>
          )}
        </div>
        {settings ? (
          <Settings workspaceSettings={host?.workspaceSettings} />
        ) : detail && w ? (
          <div className="reading-layout">
            <div className="content" key={id}>
              {refreshError}
              {!host && breadcrumb}
              {detail.note.deleted ? (
                <>
                  <h1>{detail.note.title}</h1>
                  <p>此笔记已移入回收站。</p>
                  <button
                    onClick={() =>
                      apply([{ kind: "restore", id }], detail).catch((e) =>
                        report(e.message),
                      )
                    }
                  >
                    恢复笔记
                  </button>
                </>
              ) : editing === id ? (
                <Editor
                  d={detail}
                  apply={apply}
                  done={() =>
                    setEditing((current) => (current === id ? "" : current))
                  }
                  report={report}
                />
              ) : (
                <>
                  <div className="article-head">
                    <h1>{detail.note.title}</h1>
                    <p>
                      更新于{" "}
                      {new Date(detail.note.updatedAt).toLocaleDateString(
                        "zh-CN",
                      )}
                      <span>·</span> 修订 {detail.note.version}
                    </p>
                  </div>
                  <div className="toolbar">
                    <button className="primary" onClick={() => setEditing(id)}>
                      <Pencil />
                      {hasDraft ? "继续编辑草稿" : "编辑"}
                    </button>
                    <button onClick={() => nav("公开发布")}>
                      <Globe />
                      发布
                    </button>
                    <button onClick={() => create(id)}>
                      <Plus />
                      子笔记
                    </button>
                    <button
                      className="icon"
                      aria-label="移入回收站"
                      onClick={async () => {
                        if (
                          await confirm(
                            "移入回收站",
                            "将「" +
                              detail.note.title +
                              "」移入回收站？可从回收站恢复。",
                          )
                        )
                          apply([{ kind: "trash", id }], detail).catch((e) =>
                            report(e.message),
                          );
                      }}
                    >
                      <Trash2 />
                    </button>
                  </div>
                  <MarkdownView body={detail.note.body} />
                  {!detail.note.body && (
                    <button
                      className="text-button"
                      onClick={() => setEditing(id)}
                    >
                      编写 Markdown 正文
                    </button>
                  )}
                  {!!detail.assets.length && (
                    <section className="children">
                      <h3>附件</h3>
                      {detail.assets.map((a) => (
                        <div key={a.id}>
                          <a
                            href={"/a/" + a.id}
                            target="_blank"
                            rel="noreferrer"
                          >
                            {a.name}
                          </a>
                          <button
                            aria-label={"移除附件 " + a.name}
                            onClick={() =>
                              apply(
                                [
                                  {
                                    kind: "attachment.remove",
                                    id,
                                    asset: a.id,
                                  },
                                ],
                                detail,
                              ).catch((e) => report(e.message))
                            }
                          >
                            移除
                          </button>
                        </div>
                      ))}
                    </section>
                  )}
                  {!!detail.children.length && (
                    <section className="children">
                      <h3>子笔记</h3>
                      {detail.children.map((n) => (
                        <button key={n.id} onClick={() => activate(n.id)}>
                          <FileText />
                          {n.title}
                        </button>
                      ))}
                    </section>
                  )}
                </>
              )}
            </div>
            {inspect && (
              <div className="inspect-wrap">
                <button
                  className="mobile-close"
                  onClick={() => setInspect(false)}
                >
                  <PanelLeft />
                  关闭面板
                </button>
                <Inspector
                  d={detail}
                  w={w}
                  apply={apply}
                  open={activate}
                  report={report}
                />
              </div>
            )}
          </div>
        ) : !w && !loadError ? (
          <p role="status" className="delayed-status">
            正在打开知识库…
          </p>
        ) : id && w ? (
          <section className="empty">
            {refreshError ?? (
              <p className="delayed-status" role="status">
                正在打开笔记…
              </p>
            )}
          </section>
        ) : (
          <section className="empty">
            {refreshError}
            <span className="empty-icon">
              <BookOpen />
            </span>
            <h1>
              {w
                ? active.length
                  ? "选择一篇笔记"
                  : "知识库"
                : "无法打开知识库"}
            </h1>
            {!w && loadError && (
              <p role="alert">
                {loadError}
                <button onClick={() => tryLoad((x) => x + 1)}>重试</button>
              </p>
            )}
            {w && (
              <button className="primary" onClick={() => create()}>
                <Plus />
                新建笔记
              </button>
            )}
          </section>
        )}
      </main>
      {modal && w && (
        <Modal
          title={modal}
          close={() => {
            createRequest.current++;
            setCreating(false);
            setModal("");
          }}
        >
          {modal === "新建笔记" ? (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (creating || !createTitle.trim()) return;
                const token = ++createRequest.current;
                setCreating(true);
                const key = uuid();
                try {
                  await apply([
                    {
                      kind: "create",
                      id: key,
                      title: createTitle,
                      body: "",
                      parent: createParent || null,
                      inbox,
                    },
                  ]);
                  if (token === createRequest.current) {
                    setUndo("");
                    setMessage(undefined);
                    activate(key, true);
                  }
                } catch (err) {
                  report((err as Error).message);
                } finally {
                  if (token === createRequest.current) setCreating(false);
                }
              }}
            >
              <fieldset disabled={creating} aria-busy={creating}>
                <label>
                  笔记标题
                  <input
                    data-dialog-focus
                    required
                    value={createTitle}
                    onChange={(e) => setCreateTitle(e.target.value)}
                  />
                </label>
                <label>
                  归属位置
                  <select
                    value={createParent}
                    onChange={(e) => setCreateParent(e.target.value)}
                  >
                    <option value="">根目录</option>
                    {active.map((n) => (
                      <option key={n.id} value={n.id}>
                        {n.title}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={inbox}
                    onChange={(e) => setInbox(e.target.checked)}
                  />
                  待整理
                </label>
                <button className="primary" disabled={!createTitle.trim()}>
                  {creating ? "正在创建…" : "创建并编辑"}
                </button>
              </fieldset>
            </form>
          ) : modal === "公开发布" && detail ? (
            <Publish w={w} d={detail} run={run} report={report} />
          ) : modal === "变更审阅" ? (
            <ReviewPane rev={w.revision} run={run} report={report} />
          ) : modal === "发布管理" ? (
            <section>
              {w.publications.length ? (
                w.publications.map((p) => (
                  <section className="review-card" key={p.id}>
                    <h3>{p.title}</h3>
                    <p>
                      {p.kind === "topic" ? "专题" : "文章"} ·{" "}
                      {new Date(p.at).toLocaleString()} ·{" "}
                      {p.members.some(
                        (m) =>
                          w.notes.find((n) => n.id === m.id)?.version !==
                          p.versions[m.id],
                      )
                        ? "有未发布的修改"
                        : "已发布"}
                    </p>
                    <div className="actions">
                      <a
                        href={
                          w.publicOrigin +
                          "/" +
                          (p.kind === "topic" ? "t" : "n") +
                          "/" +
                          p.id
                        }
                        target="_blank"
                        rel="noreferrer"
                      >
                        公开阅读
                      </a>
                      <button onClick={() => activate(p.members[0].id)}>
                        查看原笔记
                      </button>
                      <button
                        onClick={async () => {
                          if (
                            await confirm(
                              "确认撤回",
                              "撤回后，读者将无法再打开「" +
                                p.title +
                                "」的公开链接。",
                            )
                          )
                            run({ op: "withdraw", id: p.id }).catch((e) =>
                              report(e.message),
                            );
                        }}
                      >
                        撤回发布
                      </button>
                    </div>
                  </section>
                ))
              ) : (
                <p>暂无公开发布</p>
              )}
            </section>
          ) : modal === "操作历史" ? (
            !history ? (
              message?.error ? null : (
                <p className="delayed-status" role="status">
                  正在读取历史…
                </p>
              )
            ) : !history.length ? (
              <p>暂无操作历史</p>
            ) : (
              history.map((h) => (
                <p key={h.id}>
                  修订 {h.version} ·{" "}
                  {h.notes.map((n) => n.title).join("、") || "建议变更"}{" "}
                  <button
                    onClick={() =>
                      run({ op: "undo", id: h.id }).catch((e) =>
                        report(e.message),
                      )
                    }
                  >
                    撤销
                  </button>
                </p>
              ))
            )
          ) : listed?.length ? (
            listed.map((n) => (
              <p key={n.id}>
                <button onClick={() => activate(n.id)}>{n.title}</button>
                {n.deleted && (
                  <button
                    onClick={() =>
                      apply([{ kind: "restore", id: n.id }]).catch((e) =>
                        report(e.message),
                      )
                    }
                  >
                    恢复
                  </button>
                )}
              </p>
            ))
          ) : (
            <p>暂无笔记</p>
          )}
          {message && (
            <p role={message.error ? "alert" : "status"}>{message.text}</p>
          )}
        </Modal>
      )}
      {message && !modal && (
        <Notice
          key={message.key}
          className="toast"
          text={message.text}
          error={message.error}
          dismiss={() => report("")}
          undo={
            undo
              ? () => {
                  setUndo("");
                  run({ op: "undo", id: undo }).catch((e) => report(e.message));
                }
              : undefined
          }
        />
      )}
    </div>
  );
}
