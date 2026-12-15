import { WorkspaceSearch } from "./search.tsx";
import { useState, useEffect } from "react";
import {
  ArrowUpRight,
  FileText,
  Folder,
  Check,
  ChevronRight,
  NotebookPen,
  CalendarDays,
} from "lucide-react";
import {
  attentionRows,
  dateLabel,
  reminders,
  childrenByParent,
} from "../../planner/web/selectors.ts";
import { localDay, prettyDate } from "../../planner/shared/dates.ts";
import { active } from "../../planner/shared/model.ts";
import { workspace, useWorkspace } from "../../planner/web/workspace.ts";
import { plan, note } from "./layout.ts";
import { project, type Data } from "./projects.tsx";
export function Home({
  data,
  recent,
  error,
  loading,
  retry,
}: {
  data: Data;
  recent: string[];
  error: string;
  loading: boolean;
  retry: () => void;
}) {
  const { items, notes, links, open } = data;
  const state = useWorkspace();
  const [now, setNow] = useState(new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(timer);
  }, []);
  const today = localDay(
    now,
    state.settings.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
  );
  const tasks = [
    ...new Set([
      ...attentionRows(items, "now"),
      ...[...items.values()].filter((i) => reminders(i, today).length),
    ]),
  ];
  const groups = childrenByParent(items);
  const projects = [...new Set(links.map((l) => l.project))]
    .map((id) => items.get(id))
    .filter((i) => i && active(i));
  const reads = recent
    .map((id) => notes.find((n) => n.id === id))
    .filter((n) => !!n);
  return (
    <main className="home">
      <div className="eyeline">
        <CalendarDays />{" "}
        {prettyDate(today, {
          weekday: "long",
          year: undefined,
          day: undefined,
          month: undefined,
        })}
      </div>
      <h1>
        {prettyDate(today, { year: undefined, month: "long", day: "numeric" })}
      </h1>
      <WorkspaceSearch open={open} />
      <section>
        <header>
          <h2>今天</h2>
          <button onClick={() => open(plan({ view: "plan" }))}>
            打开规划 <ArrowUpRight />
          </button>
        </header>
        {state.status !== "ready" ? (
          <p>
            {state.status === "loading" ? "正在读取规划…" : "规划服务未连接"}
          </p>
        ) : !tasks.length ? (
          <p>今天没有待处理的事项。</p>
        ) : (
          tasks.slice(0, 8).map((i) => {
            const [flag] = reminders(i, today);
            const field =
              flag === 2
                ? "followupDate"
                : flag >= 3
                  ? "plannedDate"
                  : i.dueDate
                    ? "dueDate"
                    : "plannedDate";
            const needsReview =
              (groups.get(i.id) ?? []).some(active) ||
              i.lifecycle === "waiting";
            const detail = () => open(plan({ view: "plan", item: i.id }));
            return (
              <div className="task" key={i.id}>
                <button
                  className={needsReview ? "review-task" : "check"}
                  aria-label={(needsReview ? "查看 " : "完成 ") + i.title}
                  onClick={() => {
                    if (needsReview) {
                      detail();
                      return;
                    }
                    void workspace.enqueue({ kind: "complete", id: i.id });
                  }}
                >
                  {needsReview ? <ArrowUpRight /> : <Check />}
                </button>
                <button className="line" onClick={detail}>
                  <span>{i.title}</span>
                  <small>
                    {i[field] ? dateLabel(field, i[field], today) : "当前"}
                  </small>
                </button>
              </div>
            );
          })
        )}
      </section>
      <section>
        <header>
          <h2>最近访问</h2>
          <button onClick={() => open(note())}>
            打开知识库 <ArrowUpRight />
          </button>
        </header>
        {error ? (
          <p role="alert">
            {error}
            <button onClick={retry}>重试</button>
          </p>
        ) : loading && recent.length ? (
          <p className="delayed-status" role="status">
            正在读取最近访问…
          </p>
        ) : !reads.length ? (
          <p>在工作区打开的笔记会显示在这里。</p>
        ) : (
          reads.slice(0, 5).map((n) => (
            <button
              className="line"
              key={n.id}
              onClick={() => open(note(n.id))}
            >
              <FileText />
              <span>{n.title}</span>
              <ChevronRight />
            </button>
          ))
        )}
      </section>
      <section>
        <header>
          <h2>项目</h2>
          <button onClick={() => open(plan({ view: "tree" }))}>
            全部事项 <ArrowUpRight />
          </button>
        </header>
        <div className="shortcuts">
          {state.status !== "ready" ? null : projects.length ? (
            projects.map(
              (p) =>
                p && (
                  <button key={p.id} onClick={() => open(project(p.id))}>
                    <Folder />
                    {p.title}
                  </button>
                ),
            )
          ) : (
            <button onClick={() => open(plan({ view: "tree" }))}>
              <NotebookPen />
              从事项树开始
            </button>
          )}
        </div>
      </section>
    </main>
  );
}
