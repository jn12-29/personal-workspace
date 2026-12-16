import { RecordVisibility } from "../../planner/web/components/record-visibility.tsx";
import { ThemeSelector } from "../../../packages/ui/theme.tsx";
import { useState } from "react";
import { ArrowRight } from "lucide-react";
import { workspace, useWorkspace } from "../../planner/web/workspace.ts";
import { Timezone } from "../../planner/web/components/timezone.tsx";
import { plan } from "./layout.ts";
import type { ServiceInfo } from "./main.tsx";
export function Preferences({
  service,
  open,
  recent,
  tabs,
  clear,
  reset,
}: {
  service: ServiceInfo;
  open: (key: string) => void;
  recent: number;
  tabs: number;
  clear: () => void;
  reset: () => void;
}) {
  const state = useWorkspace();
  const timezone =
    state.settings.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;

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
            <RecordVisibility />
            <Timezone
              timezone={timezone}
              save={(timezone) =>
                workspace.enqueue({ kind: "settings", timezone })
              }
            />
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
            <div className="setting-row">
              <div>
                <strong>{service.product}</strong>{" "}
                <span className="service-version">
                  v{service.version} ·{" "}
                  {service.mode === "development" ? "开发环境" : "生产环境"}
                </span>
                <small>{service.origin}</small>
              </div>
              <div className="button-group">
                <button
                  className="button quiet"
                  onClick={() => open(plan({ view: "settings" }))}
                >
                  规划设置
                  <ArrowRight />
                </button>
                <button
                  className="button quiet"
                  onClick={() => open("knowledge/settings")}
                >
                  知识库设置
                  <ArrowRight />
                </button>
              </div>
            </div>
            <div className="setting-row">
              <div>
                <strong>Workspace CLI</strong>
                <small>workspace config --server {service.origin}</small>
              </div>
              <div className="button-group">
                <a className="button quiet" href="/install/cli.tgz">
                  下载 CLI
                </a>
                <a
                  className="button quiet"
                  href="/install/agent-guide"
                  target="_blank"
                  rel="noreferrer"
                >
                  接入指南
                </a>
              </div>
            </div>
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
                工作区备份与规划导出
                <ArrowRight />
              </button>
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
                选中分隔线后按 <kbd>← →</kbd>，按住 Shift
                加快调整。双击或按回车均分，拖动中按 Esc 取消。
              </dd>
            </dl>
          </section>
        </div>
      </div>
    </main>
  );
}
