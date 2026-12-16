import { useListMotion } from "../../../packages/ui/list-motion.ts";
import { useSort, rearrange } from "../../../packages/ui/sort.ts";
import { Divider, columns, defaultSidebar } from "./divider.tsx";
import { Preferences } from "./settings.tsx";
import { useState, useEffect, useRef, type CSSProperties } from "react";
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
import "../../../packages/ui/theme.css";
const layoutKey = "workspace-layout",
  accessKey = "workspace-recent";
export type ServiceInfo = {
  origin: string;
  product: string;
  version: string;
  mode: "development" | "production";
};
function Startup() {
  const [service, setService] = useState<ServiceInfo>();
  const [failed, setFailed] = useState(false);
  const [attempt, retry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/service", {
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]),
    })
      .then(async (response) => {
        if (!response.ok) throw Error(response.statusText);
        const info: ServiceInfo = await response.json();
        document.documentElement.dataset.origin = info.origin;
        setService(info);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [attempt]);
  if (service) return <Shell service={service} />;
  return (
    <main className="ws-start" role="status">
      <h1>Workspace</h1>
      {failed ? (
        <>
          <p>无法读取服务信息，请检查工作区连接。</p>
          <button
            onClick={() => {
              setFailed(false);
              retry((i) => i + 1);
            }}
          >
            重试连接
          </button>
        </>
      ) : (
        <p className="delayed-status">正在连接工作区…</p>
      )}
    </main>
  );
}
const compactSplit = matchMedia("(max-width: 1110px)");
const narrow = matchMedia("(max-width: 800px)");
const planner = plan({ view: "plan" });
const read = (key: string) => readRoute(key.slice(7));
const knowledgeSettings = "knowledge/settings";
const idOf = (key: string) =>
  key === knowledgeSettings ? "" : key.slice(note().length);
function address() {
  const key = location.hash.slice(1);
  if (key.startsWith("planner?")) return plan(read(key));
  if (
    /^knowledge\/[a-f0-9-]*$/i.test(key) ||
    key === knowledgeSettings ||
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
function Shell({ service }: { service: ServiceInfo }) {
  const state = useWorkspace();
  const [layout, set] = useState(restore),
    [small, size] = useState(narrow.matches),
    [compact, setCompact] = useState(compactSplit.matches),
    [drawer, show] = useState(false);
  const { current, tabs, panel, other } = layout;
  const tabStrip = useListMotion(tabs, true);
  const tabSort = useSort(
    (move) =>
      set((l) => ({ ...l, tabs: rearrange(l.tabs, move, (key) => key) })),
    true,
  );
  const [recent, visit] = useState<string[]>(() =>
    JSON.parse(localStorage.getItem(accessKey) ?? "[]"),
  );
  const [summary, update] = useState<Workspace>(),
    [error, fail] = useState("");
  const [target, manage] = useState<Target>(),
    [sidebar, mount] = useState<HTMLDivElement | null>(null);
  const [edit, editNote] = useState("");

  const toggle = useRef<HTMLButtonElement>(null);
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
    update((prev) =>
      prev && prev.epoch === w.epoch && prev.revision > w.revision ? prev : w,
    );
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
      setCompact(compactSplit.matches);
      show(false);
    };
    const back = () => {
      const key = address() || "home";
      set((l) => select(l, key));
      show(false);
    };
    narrow.addEventListener("change", resize);
    compactSplit.addEventListener("change", resize);
    window.addEventListener("hashchange", back);
    window.addEventListener("focus", refresh);
    return () => {
      narrow.removeEventListener("change", resize);
      compactSplit.removeEventListener("change", resize);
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
  }, [layout]);
  useEffect(() => {
    if (address() !== current) history.pushState(null, "", "#" + current);
  }, [current]);
  useEffect(() => {
    document
      .querySelector(".ws-tabs .current")
      ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [current, summary?.revision, state.revision, small]);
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
  }, [kind, panel]);
  function open(key: string, editing = false) {
    editNote(editing ? key : "");

    set((l) => (l.current === key ? l : select(l, key)));
    show(false);
  }
  function switchPanel(p: Panel) {
    const key = p === "planner" ? planner : note();
    if (p !== "projects" && kind !== p) {
      const next = tabs.findLast((t) => panelFor(t) === p) ?? key;

      set({ ...select(layout, next), panel: p });
    } else set({ ...layout, panel: p });
    show(overlay);
  }
  function title(key: string) {
    if (key === "home") return "首页";
    if (key === knowledgeSettings) return "知识库设置";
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
  const tabTitle = title(current);
  useEffect(() => {
    document.title =
      (service.mode === "development" ? "[开发] " : "") +
      tabTitle +
      " · Workspace";
  }, [tabTitle, service.mode]);
  const external = "/#" + current;
  const overlay = small || (two && compact);
  const showSide = !!panel && (!overlay || drawer);
  const sidebarWidth = layout.sidebar ?? defaultSidebar;
  const [windowWidth, setWidth] = useState(innerWidth);
  useEffect(() => {
    const resize = () => setWidth(innerWidth);
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, []);
  const panesWidth =
    windowWidth - 62 - 5 - (showSide && !overlay ? sidebarWidth + 1 : 0);
  const minimum = two ? Math.max(32, Math.ceil(32000 / panesWidth)) : 32;
  const ratio = Math.max(minimum, Math.min(layout.ratio, 100 - minimum));
  const icons = [
    ["home", "首页", House],
    ["projects", "项目", FolderTree],
    ["planner", "规划", CalendarCheck],
    ["knowledge", "知识库", BookOpen],
    ["settings", "工作区设置", Settings],
  ] as const;

  const closeDrawer = () => show(false);
  return (
    <div
      className="workspace"
      onKeyDown={(e) => {
        if (
          (e.metaKey || e.ctrlKey) &&
          e.key.toLowerCase() === "k" &&
          !e.nativeEvent.isComposing &&
          current === "home" &&
          !document.querySelector("dialog[open]")
        ) {
          e.preventDefault();
          show(false);
          requestAnimationFrame(() =>
            document
              .querySelector<HTMLInputElement>(
                ".pane.selected .workspace-search input",
              )
              ?.select(),
          );
        }
        if (
          e.key === "Escape" &&
          overlay &&
          showSide &&
          !e.nativeEvent.isComposing &&
          !e.defaultPrevented &&
          !document.querySelector("dialog[open]")
        ) {
          e.stopPropagation();
          closeDrawer();
          toggle.current?.focus({ preventScroll: true });
        }
      }}
    >
      <nav className="ws-rail" aria-label="应用">
        <img className="mark" src="/workspace.svg" alt="Workspace" />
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
                if (!overlay) set({ ...layout, panel: "" });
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
            ref={toggle}
            title={showSide ? "收起侧栏" : "展开侧栏"}
            aria-label="切换侧栏"
            aria-expanded={showSide}
            onClick={() => {
              if (showSide) {
                if (!overlay) set({ ...layout, panel: "" });
                show(false);
              } else switchPanel(panel || kind || "projects");
            }}
          >
            <PanelLeft />
          </button>
          {service.mode === "development" && (
            <span className="ws-dev">开发环境</span>
          )}
          <div ref={tabStrip} className="ws-tabs">
            {tabs.map((key) => {
              const Icon =
                key === "home"
                  ? House
                  : key === "settings" || key === knowledgeSettings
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
                  {...tabSort.row(key)}
                >
                  <button
                    {...(tabs.length > 1 ? tabSort.handle(tabs, key) : {})}
                    aria-current={current === key ? "page" : undefined}
                    title={
                      title(key) +
                      (tabs.length > 1 ? " · 拖动排序，Alt + ← → 移动" : "")
                    }
                    onClick={() => open(key)}
                  >
                    <Icon />
                    <span>{title(key)}</span>
                  </button>
                  {(tabs.length > 1 || key !== "home") && (
                    <button
                      aria-label={"关闭 " + title(key)}
                      onClick={() => set(close(layout, key))}
                    >
                      <X />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
          {!tabs.includes("home") && (
            <button
              title="打开首页"
              aria-label="打开首页"
              onClick={() => open("home")}
            >
              <House />
            </button>
          )}
          {(pid || nid) && (
            <button
              title="项目关联"
              aria-label="项目关联"
              onClick={() =>
                manage({ project: pid, note: nid, parent: layout.parents[nid] })
              }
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
                show(false);
                set(split(layout));
              }}
            >
              <Columns2 />
            </button>
          )}
        </header>
        <div
          className={overlay ? "work overlay-nav" : "work"}
          style={{ "--sidebar": sidebarWidth + "px" } as CSSProperties}
        >
          {overlay && (
            <button
              className="veil"
              inert={!showSide}
              aria-label="关闭导航"
              onClick={closeDrawer}
            />
          )}
          <aside
            className="ws-side"
            aria-label="应用导航"
            hidden={!showSide && !overlay}
            inert={!showSide}
          >
            {panel === "projects" && (
              <>
                <h2>项目</h2>
                <ProjectTree data={data} linkedOnly />
              </>
            )}
            {panel === "planner" && (
              <>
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
                <div className="ws-planner">
                  <ProjectTree data={data} linkedOnly={false} />
                </div>
              </>
            )}
            <div
              ref={mount}
              hidden={panel !== "knowledge"}
              className="ws-knowledge slot"
            />
          </aside>
          {showSide && !overlay && (
            <Divider
              sidebar
              ratio={sidebarWidth}
              commit={(sidebar) => set((l) => ({ ...l, sidebar }))}
            />
          )}
          <div
            className="panes"
            inert={overlay && showSide}
            style={{
              gridTemplateColumns: two ? columns(ratio) : "minmax(0,1fr)",
            }}
            onClick={(e) => {
              const a = (e.target as Element).closest("a");
              if (a?.getAttribute("href")?.startsWith("/n/")) {
                e.preventDefault();
                open(note(a.pathname.slice(3)));
              }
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
                    <Home
                      loading={!summary}
                      retry={refresh}
                      data={data}
                      recent={recent}
                      error={error}
                    />
                  ) : key === "settings" ? (
                    <Preferences
                      open={open}
                      service={service}
                      tabs={tabs.length}
                      recent={recent.length}
                      reset={() => set(initial)}
                      clear={() => visit([])}
                    />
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
                        settings: key === knowledgeSettings,
                        openSettings: () => open(knowledgeSettings),
                        workspaceSettings: () => open("settings"),
                        visible,
                        parent: layout.parents[idOf(key)],
                        active,
                        edit: edit === key,
                        sidebar: active ? sidebar : null,
                        reveal: () => switchPanel("knowledge"),
                        hideSidebar: closeDrawer,
                        open: (id, editing) => open(note(id), editing),
                        changed,
                      }}
                    />
                  )}
                </div>
              );
            })}
            {two && (
              <Divider
                minimum={minimum}
                ratio={ratio}
                commit={(next) => set((l) => ({ ...l, ratio: next }))}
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
createRoot(document.getElementById("root")!).render(<Startup />);
