import { useState, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  House,
  FolderTree,
  BookOpen,
  CalendarCheck,
  Settings,
  PanelLeft,
  Columns2,
  X,
  ExternalLink,
  Link2,
  FileText,
  Plus,
  ListTree,
} from "lucide-react";
import {
  App as Planner,
  navigation,
  readRoute,
} from "../../planner/web/app.tsx";
import { workspace, useWorkspace } from "../../planner/web/workspace.ts";
import { Feedback } from "../../planner/web/components/overlays.tsx";
import { App as Knowledge } from "../../knowledge/web/app.tsx";
import { request, type Workspace } from "../../knowledge/web/client.ts";
import {
  initial,
  plan,
  note,
  select,
  split,
  close,
  panelFor,
  type Layout,
  type Panel,
} from "./layout.ts";
import { Links, ProjectTree, type Target } from "./projects.tsx";
import { Home } from "./home.tsx";
import "../../../packages/ui/tokens.css";
import "../../planner/web/styles.css";
import "../../knowledge/web/styles.css";
import "./styles.css";
const layoutKey = "workspace-layout",
  accessKey = "workspace-recent";
const origins = (await fetch("/origins").then((r) => r.json())) as {
  planner: string;
  knowledge: string;
};
Object.assign(document.documentElement.dataset, origins);
const narrow = matchMedia("(max-width: 800px)");
const planner = plan({ view: "plan" });
const read = (key: string) => readRoute(key.slice(7));
const idOf = (key: string) => key.slice(note().length);
function address() {
  const key = location.hash.slice(1);
  if (key.startsWith("planner?")) return plan(read(key));
  if (
    /^knowledge\/[a-f0-9-]*$/i.test(key) ||
    key === "settings" ||
    key === "home"
  )
    return key;
  return "";
}
function restore(): Layout {
  const layout: Layout =
    JSON.parse(localStorage.getItem(layoutKey) ?? "null") ?? initial;
  const key = address();
  return key && key !== layout.current ? select(layout, key) : layout;
}
function Shell() {
  const state = useWorkspace();
  const [layout, set] = useState(restore),
    [small, size] = useState(narrow.matches),
    [drawer, show] = useState(false);
  const { current, tabs, panel, other, ratio } = layout;
  const [recent, visit] = useState<string[]>(() =>
    JSON.parse(localStorage.getItem(accessKey) ?? "[]"),
  );
  const [summary, update] = useState<Workspace>(),
    [error, fail] = useState("");
  const [target, manage] = useState<Target>(),
    [sidebar, mount] = useState<HTMLDivElement | null>(null);
  const [edit, editNote] = useState("");

  const area = useRef<HTMLDivElement>(null);
  const two = !small && !!other;
  const notes = summary?.notes.filter((n) => !n.deleted) ?? [];
  const links = state.settings.projectLinks ?? [];
  const kind = panelFor(current);
  const route = kind === "planner" ? read(current) : undefined;
  const pid = route?.item || route?.focus || "";
  const nid = kind === "knowledge" ? idOf(current) : "";
  function openBranch(id: string, parent: string | null) {
    const key = note(id);
    set((l) => ({
      ...select(l, key),
      parents: { ...l.parents, [id]: parent },
    }));
    show(false);
  }
  const data = { items: state.items, notes, links, open, manage, openBranch };
  function changed(w: Workspace) {
    update(w);
    fail("");
  }
  function refresh() {
    void request<Workspace>("/workspace")
      .then(changed)
      .catch(() => fail("知识服务未连接"));
  }
  useEffect(() => {
    void workspace.initialize(true);
    const resize = () => {
      size(narrow.matches);
      show(false);
    };
    const back = () => {
      const key = address() || "home";
      set((l) => select(l, key));
      show(false);
    };
    narrow.addEventListener("change", resize);
    window.addEventListener("hashchange", back);
    window.addEventListener("focus", refresh);
    return () => {
      narrow.removeEventListener("change", resize);
      window.removeEventListener("hashchange", back);
      window.removeEventListener("focus", refresh);
    };
  }, []);
  useEffect(() => {
    if (state.settings.theme === "system")
      delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = state.settings.theme;
  }, [state.settings.theme]);
  useEffect(() => {
    localStorage.setItem(layoutKey, JSON.stringify(layout));
    if (address() !== current) history.pushState(null, "", "#" + current);
    document
      .querySelector(".ws-tabs .current")
      ?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [layout, summary?.revision]);
  useEffect(() => {
    if (nid)
      visit((prev) => [nid, ...prev.filter((x) => x !== nid)].slice(0, 16));
  }, [nid]);
  useEffect(
    () => localStorage.setItem(accessKey, JSON.stringify(recent)),
    [recent],
  );
  useEffect(() => {
    if (kind !== "knowledge") refresh();
  }, [current, panel]);
  function open(key: string, editing = false) {
    editNote(editing ? key : "");

    set((l) => select(l, key));
    show(false);
  }
  function switchPanel(p: Panel) {
    const key = p === "planner" ? planner : note();
    if (p !== "projects" && kind !== p) {
      const next = tabs.findLast((t) => panelFor(t) === p) ?? key;

      set({ ...select(layout, next), panel: p });
    } else set({ ...layout, panel: p });
    show(true);
  }
  function title(key: string) {
    if (key === "home") return "首页";
    if (key === "settings") return "工作区设置";
    if (panelFor(key) === "knowledge")
      return (
        notes.find((n) => n.id === idOf(key))?.title ??
        (idOf(key) ? "笔记" : "知识库")
      );
    const r = read(key);
    return (
      state.items.get(r.item || r.focus || "")?.title ??
      (r.record
        ? "随想详情"
        : (navigation.find((n) => n[0] === r.view)?.[1] ??
          (r.view === "review" ? "回顾" : "规划设置")))
    );
  }
  const external = route
    ? origins.planner + "/?" + current.slice(8)
    : origins.knowledge + (nid ? "/n/" + nid : "/");
  const showSide = !!panel && (!small || drawer);
  const icons = [
    ["home", "首页", House],
    ["projects", "项目", FolderTree],
    ["planner", "规划", CalendarCheck],
    ["knowledge", "知识库", BookOpen],
    ["settings", "工作区设置", Settings],
  ] as const;
  const bounds = (value: number) => Math.min(68, Math.max(32, value));
  const closeDrawer = () => show(false);
  return (
    <div
      className="workspace"
      onKeyDown={(e) => {
        if (e.key === "Escape") closeDrawer();
      }}
    >
      <nav className="ws-rail" aria-label="应用">
        <div className="mark" title="Workspace">
          <i />
          <i />
          <i />
        </div>
        {icons.map(([id, label, Icon]) => (
          <button
            key={id}
            title={label}
            aria-label={label}
            aria-pressed={
              id ===
              (panel === "projects" && showSide ? "projects" : kind || current)
            }
            onClick={() => {
              if (id === "home" || id === "settings") {
                set({ ...select(layout, id), panel: "" });
                show(false);
              } else if (panel === id && showSide) {
                set({ ...layout, panel: "" });
                show(false);
              } else switchPanel(id);
            }}
          >
            <Icon />
            <span>{label}</span>
          </button>
        ))}
      </nav>
      <div className="center">
        <header className="ws-top">
          <button
            title="切换侧栏"
            aria-label="切换侧栏"
            aria-expanded={showSide}
            onClick={() => {
              if (showSide) {
                set({ ...layout, panel: "" });
                show(false);
              } else switchPanel(panel || kind || "projects");
            }}
          >
            <PanelLeft />
          </button>
          <div className="ws-tabs">
            {tabs.map((key) => {
              const Icon =
                key === "home"
                  ? House
                  : key === "settings"
                    ? Settings
                    : panelFor(key) === "knowledge"
                      ? FileText
                      : read(key).focus
                        ? ListTree
                        : CalendarCheck;
              return (
                <div
                  className={
                    "ws-tab " +
                    (current === key
                      ? "current"
                      : key === other && two
                        ? "second"
                        : "")
                  }
                  key={key}
                >
                  <button
                    aria-current={current === key ? "page" : undefined}
                    title={title(key)}
                    onClick={() => open(key)}
                  >
                    <Icon />
                    <span>{title(key)}</span>
                  </button>
                  <button
                    aria-label={"关闭 " + title(key)}
                    onClick={() => set(close(layout, key))}
                  >
                    <X />
                  </button>
                </div>
              );
            })}
          </div>
          <button
            title="打开首页"
            aria-label="打开首页"
            onClick={() => open("home")}
          >
            <Plus />
          </button>
          {(pid || nid) && (
            <button
              title="项目关联"
              aria-label="项目关联"
              onClick={() => manage({ project: pid, note: nid })}
            >
              <Link2 />
            </button>
          )}
          {kind && (
            <a
              href={external}
              target="_blank"
              rel="noreferrer"
              aria-label="独立打开"
              title="独立打开"
            >
              <ExternalLink />
            </a>
          )}
          {!small && (
            <button
              title={two ? "合并分屏" : "左右分屏"}
              aria-label={two ? "合并分屏" : "左右分屏"}
              aria-pressed={two}
              onClick={() => {
                set(split(layout));
              }}
            >
              <Columns2 />
            </button>
          )}
        </header>
        <div className="work">
          {small && showSide && (
            <button
              className="veil"
              aria-label="关闭导航"
              onClick={closeDrawer}
            />
          )}
          <aside className="ws-side" hidden={!showSide}>
            {panel === "projects" && (
              <>
                <h2>项目</h2>
                <ProjectTree data={data} linkedOnly />
              </>
            )}
            {panel === "planner" && (
              <>
                <h2>规划</h2>
                {[
                  ...navigation,
                  ["review", "回顾", FileText] as const,
                  ["settings", "设置", Settings] as const,
                ].map(([view, label, Icon]) => (
                  <button
                    key={view}
                    className="node"
                    aria-current={route?.view === view ? "page" : undefined}
                    onClick={() => open(plan({ view }))}
                  >
                    <Icon />
                    {label}
                  </button>
                ))}
                <h3>事项树</h3>
                <ProjectTree data={data} linkedOnly={false} />
              </>
            )}
            <div
              ref={mount}
              hidden={panel !== "knowledge"}
              className="ws-knowledge slot"
            />
          </aside>
          <div
            className="panes"
            ref={area}
            style={{
              gridTemplateColumns: two
                ? ratio + "fr 5px " + (100 - ratio) + "fr"
                : "minmax(0,1fr)",
            }}
            onClick={(e) => {
              const a = (e.target as Element).closest("a");
              if (a?.getAttribute("href")?.startsWith("/n/")) {
                e.preventDefault();
                open(note(a.pathname.slice(3)));
              }
              if (a?.getAttribute("href")?.startsWith("/pdf/"))
                a.href = origins.knowledge + a.pathname;
            }}
          >
            {tabs.map((key) => {
              const app = panelFor(key),
                active = current === key,
                visible = active || (two && other === key);
              return (
                <div
                  key={key}
                  hidden={!visible}
                  className={
                    "pane ws-" + (app || key) + (active ? " selected" : "")
                  }
                  style={{
                    gridColumn: two && active === layout.reversed ? 3 : 1,
                    gridRow: 1,
                  }}
                  onPointerDownCapture={() => {
                    if (!active)
                      set((l) => ({
                        ...select(l, key),
                        panel:
                          l.panel === "projects"
                            ? l.panel
                            : l.panel
                              ? panelFor(key)
                              : "",
                      }));
                  }}
                  onFocusCapture={() => {
                    if (!active && visible) open(key);
                  }}
                >
                  {key === "home" ? (
                    <Home data={data} recent={recent} error={error} />
                  ) : key === "settings" ? (
                    <main className="home prefs">
                      <h1>工作区设置</h1>
                      <h2>外观</h2>
                      <div className="shortcuts">
                        {(["system", "light", "dark"] as const).map(
                          (theme, i) => (
                            <button
                              key={theme}
                              aria-pressed={state.settings.theme === theme}
                              onClick={() =>
                                void workspace.enqueue({
                                  kind: "settings",
                                  theme,
                                })
                              }
                            >
                              {["跟随系统", "浅色", "深色"][i]}
                            </button>
                          ),
                        )}
                      </div>
                      <h2>布局</h2>
                      <button
                        className="node"
                        onClick={() => {
                          set(initial);
                        }}
                      >
                        恢复初始布局
                      </button>
                      <button className="node" onClick={() => visit([])}>
                        清空最近访问
                      </button>
                      <h2>独立应用</h2>
                      <a className="line" href={origins.planner}>
                        Planner <ExternalLink />
                      </a>
                      <a className="line" href={origins.knowledge}>
                        Knowledge <ExternalLink />
                      </a>
                    </main>
                  ) : app === "planner" ? (
                    <Planner
                      host={{
                        route: read(key),
                        active,
                        navigate: (r, replace) => {
                          const next = plan(r);
                          if (replace && tabs.includes(next) && next !== key)
                            set(select(close(layout, key), next));
                          else if (replace)
                            set({
                              ...layout,
                              current: next,
                              tabs: tabs.map((t) => (t === key ? next : t)),
                            });
                          else open(next);
                        },
                      }}
                    />
                  ) : (
                    <Knowledge
                      host={{
                        id: idOf(key),
                        visible,
                        parent: layout.parents[idOf(key)],
                        active,
                        edit: edit === key,
                        sidebar: active ? sidebar : null,
                        reveal: () => switchPanel("knowledge"),
                        open: (id, editing) => open(note(id), editing),
                        changed,
                      }}
                    />
                  )}
                </div>
              );
            })}
            {two && (
              <div
                className="divider"
                role="separator"
                aria-label="调整分屏宽度"
                aria-orientation="vertical"
                aria-valuenow={Math.round(ratio)}
                tabIndex={0}
                onKeyDown={(e) => {
                  if (["ArrowLeft", "ArrowRight"].includes(e.key))
                    set({
                      ...layout,
                      ratio: bounds(ratio + (e.key === "ArrowLeft" ? -3 : 3)),
                    });
                }}
                onPointerDown={(e) =>
                  e.currentTarget.setPointerCapture(e.pointerId)
                }
                onPointerMove={(e) => {
                  if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                    const box = area.current!.getBoundingClientRect();
                    set({
                      ...layout,
                      ratio: bounds(((e.clientX - box.left) * 100) / box.width),
                    });
                  }
                }}
              />
            )}
          </div>
        </div>
      </div>
      {target && (
        <Links target={target} data={data} dismiss={() => manage(undefined)} />
      )}
      {state.feedback && (
        <div className="ws-planner">
          <Feedback
            key={state.feedback.id}
            value={state.feedback}
            onUndo={() => workspace.undo()}
          />
        </div>
      )}
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<Shell />);
