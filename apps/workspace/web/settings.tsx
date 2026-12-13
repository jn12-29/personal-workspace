import { ThemeSelector } from "../../../packages/ui/theme.tsx";
import { useState, useEffect } from "react";
import { ExternalLink, RefreshCw, ArrowRight } from "lucide-react";
import { workspace, useWorkspace } from "../../planner/web/workspace.ts";
import { validTimezone } from "../../planner/shared/dates.ts";
import { plan } from "./layout.ts";
import pkg from "../package.json" with { type: "json" };

function Service({
  name,
  origin,
  path,
  configure,
}: {
  name: string;
  origin: string;
  path: string;
  configure: () => void;
}) {
  const [version, setVersion] = useState<string>();
  const [attempt, retry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    fetch(path, {
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]),
    })
      .then(async (r) => {
        if (!r.ok) throw Error();
        return r.json();
      })
      .then((data) => setVersion(data.version))
      .catch(() => {
        if (!controller.signal.aborted) setVersion("");
      });
    return () => controller.abort();
  }, [path, attempt]);
  return (
    <div className="setting-row">
      <div>
        <strong>{name}</strong>{" "}
        <span className="service-version" role="status">
          {version === undefined
            ? "连接中…"
            : version
              ? "v" + version
              : "连接失败"}
        </span>
        <small>{origin}</small>
      </div>
      <div className="button-group">
        {version === "" && (
          <button
            className="button quiet"
            onClick={() => {
              setVersion(undefined);
              retry((n) => n + 1);
            }}
          >
            <RefreshCw />
            重试
          </button>
        )}
        <a
          className="button quiet"
          href={origin}
          target="_blank"
          rel="noreferrer"
          aria-label={"独立打开 " + name}
        >
          独立打开
          <ExternalLink />
        </a>
        <button
          className="button quiet"
          onClick={configure}
          aria-label={name + " 设置"}
        >
          设置
          <ArrowRight />
        </button>
      </div>
    </div>
  );
}

export function Preferences({
  origins,
  open,
  recent,
  tabs,
  clear,
  reset,
}: {
  origins: { planner: string; knowledge: string };
  open: (key: string) => void;
  recent: number;
  tabs: number;
  clear: () => void;
  reset: () => void;
}) {
  const state = useWorkspace();
  const timezone =
    state.settings.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  const [zone, setZone] = useState<string>();
  const [confirm, setConfirm] = useState<"layout" | "recent">();
  return (
    <main className="ws-planner preferences">
      <div className="page">
        <header className="page-heading">
          <h1>工作区设置</h1>
        </header>
        <div className="settings">
          <section>
            <h2>外观与时间</h2>
            <div className="setting-row">
              <div>
                <strong>主题</strong>
                <small>应用于工作区、内嵌知识库和规划</small>
              </div>
              <ThemeSelector
                value={state.settings.theme}
                change={(theme) =>
                  void workspace.enqueue({ kind: "settings", theme })
                }
              />
            </div>
            <form
              className="setting-row"
              onSubmit={(e) => {
                e.preventDefault();
                if (zone && validTimezone(zone)) {
                  void workspace.enqueue({ kind: "settings", timezone: zone });
                  setZone(undefined);
                }
              }}
            >
              <label htmlFor="ws-timezone">
                <strong>工作区时区</strong>
              </label>
              <div className="button-group">
                <input
                  id="ws-timezone"
                  list="ws-timezones"
                  value={zone ?? timezone}
                  onChange={(e) => setZone(e.target.value)}
                />
                <datalist id="ws-timezones">
                  {Intl.supportedValuesOf("timeZone").map((z) => (
                    <option key={z} value={z} />
                  ))}
                </datalist>
                {zone !== undefined && zone !== timezone && (
                  <button
                    className="button primary"
                    disabled={!validTimezone(zone)}
                  >
                    更新时区
                  </button>
                )}
              </div>
              {zone !== undefined && !validTimezone(zone) && (
                <small className="field-error">请选择有效的 IANA 时区。</small>
              )}
            </form>
          </section>
          <section>
            <h2>本机布局与访问记录</h2>
            <div className="setting-row">
              <div>
                <strong>标签页与分屏</strong>
                <small>当前打开 {tabs} 个标签页。恢复后只保留首页。</small>
              </div>
              <button
                className="button quiet"
                onClick={() => setConfirm("layout")}
              >
                恢复初始布局
              </button>
            </div>
            <div className="setting-row">
              <div>
                <strong>最近访问</strong>
                <small>此浏览器记录了 {recent} 篇笔记，清空后原文保留。</small>
              </div>
              <button
                className="button quiet"
                disabled={!recent}
                onClick={() => setConfirm("recent")}
              >
                清空最近访问
              </button>
            </div>
            {confirm && (
              <div className="setting-row" role="group" aria-label="确认操作">
                <span>
                  {confirm === "layout"
                    ? "关闭其他标签页并返回首页？"
                    : "清空此浏览器的访问记录？"}
                </span>
                <div className="button-group">
                  <button
                    className="button quiet"
                    onClick={() => setConfirm(undefined)}
                  >
                    取消
                  </button>
                  <button
                    className="button primary"
                    onClick={() => {
                      if (confirm === "layout") reset();
                      else clear();
                      setConfirm(undefined);
                    }}
                  >
                    {confirm === "layout" ? "确认恢复" : "确认清空"}
                  </button>
                </div>
              </div>
            )}
          </section>
          <section>
            <h2>应用与连接</h2>
            <Service
              name="Planner"
              origin={origins.planner}
              path="/api/agent/describe"
              configure={() => open(plan({ view: "settings" }))}
            />
            <Service
              name="Knowledge"
              origin={origins.knowledge}
              path="/knowledge/api/agent/describe"
              configure={() => open("knowledge/settings")}
            />
          </section>
          <section>
            <h2>数据与同步</h2>
            <div className="setting-row">
              <div>
                <strong>规划数据</strong>
                <small>
                  {state.pending.length
                    ? state.pending.length + " 项待同步"
                    : "没有待同步的修改"}
                </small>
              </div>
              <button
                className="button quiet"
                onClick={() => open(plan({ view: "settings" }))}
              >
                备份与导出
                <ArrowRight />
              </button>
            </div>
            <div className="setting-row">
              <strong>Personal Workspace</strong>
              <small>
                v{pkg.version} · {location.origin}
              </small>
            </div>
          </section>
          <section>
            <h2>键盘快捷键</h2>
            <dl className="workspace-keys">
              <dt>搜索当前应用</dt>
              <dd>
                <kbd>⌘ / Ctrl + K</kbd>
              </dd>
              <dt>快速记录或新建笔记</dt>
              <dd>
                <kbd>N</kbd>
              </dd>
              <dt>保存笔记</dt>
              <dd>
                <kbd>⌘ / Ctrl + S</kbd>
              </dd>
              <dt>调整分屏宽度</dt>
              <dd>
                选中分隔线后按 <kbd>← →</kbd>
              </dd>
            </dl>
          </section>
        </div>
      </div>
    </main>
  );
}
