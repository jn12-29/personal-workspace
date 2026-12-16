import { MoveActions } from "../../../../packages/ui/move-actions.tsx";
import { ArchiveToggle } from "./record-visibility.tsx";
import { useNearby } from "../nearby.ts";
import {
  useSort,
  rearrange,
  type Placement,
} from "../../../../packages/ui/sort.ts";
import {
  ChevronsDownUp,
  ChevronsUpDown,
  GripVertical,
  ChevronDown,
  ChevronRight,
  NotebookPen,
} from "lucide-react";
import { recordHeading, visibleRecords } from "../../shared/model.ts";
import {
  startTransition,
  useEffect,
  useOptimistic,
  useState,
  type ReactNode,
} from "react";
import { useStream } from "../stream.tsx";
import { X } from "lucide-react";
import ReactMarkdown from "react-markdown";
import { localDay, prettyDate } from "../../shared/dates.ts";
import type { Item } from "../../shared/model.ts";
import { labels, uuid } from "../../shared/model.ts";
import type { PlannerRecord, RecordScope } from "../../shared/records.ts";
import { useResource } from "../resource.ts";
import { pathText } from "../selectors.ts";
import { useWorkspace, workspace, type Pending } from "../workspace.ts";
import {
  Capture,
  Confirm,
  Empty,
  SectionToggle,
  Section,
} from "./primitives.tsx";

export type RecordPreview = PlannerRecord & {
  excerpt?: string;
  truncated?: boolean;
};
export type RecordPage = {
  rows: RecordPreview[];
  total: number;
};
export const recordDatePreferencesKey = "xu-record-date-folds";

export function RecordDateGroups({
  days,
  scope,
  renderRows,
}: {
  days: ReadonlyMap<string, RecordPage["rows"]>;
  scope: RecordScope;
  renderRows: (records: RecordPage["rows"]) => ReactNode;
}) {
  const [folded, setFolded] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(recordDatePreferencesKey) ?? "[]");
    } catch {
      return [];
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(recordDatePreferencesKey, JSON.stringify(folded));
    } catch {
      // Keep the current view usable without browser storage.
    }
  }, [folded]);
  const months = Map.groupBy(
    [...days].sort(([a], [b]) => b.localeCompare(a)),
    ([day]) => day.slice(0, 7),
  );

  function toggle(key: string) {
    setFolded((previous) =>
      previous.includes(key)
        ? previous.filter((entry) => entry !== key)
        : [...previous, key],
    );
  }

  return [...months].map(([month, dates]) => {
    const monthKey = scope + ":" + month;
    const monthOpen = !folded.includes(monthKey);
    return (
      <section key={month} className="record-month">
        <h3>
          <SectionToggle open={monthOpen} toggle={() => toggle(monthKey)}>
            {prettyDate(month + "-01", { day: undefined })}
          </SectionToggle>
        </h3>
        <div hidden={!monthOpen}>
          {dates.map(([day, records]) => {
            const dayKey = scope + ":" + day;
            const dayOpen = !folded.includes(dayKey);
            return (
              <section key={day} className="record-day">
                <h4>
                  <SectionToggle open={dayOpen} toggle={() => toggle(dayKey)}>
                    {prettyDate(day, { year: undefined })}
                  </SectionToggle>
                </h4>
                <div hidden={!dayOpen}>{renderRows(records)}</div>
              </section>
            );
          })}
        </div>
      </section>
    );
  });
}

type RecordDetails = PlannerRecord & {
  sources?: {
    id: string;
    type: "item" | "record";
    title?: string;
    status: "current" | "edited" | "unavailable";
  }[];
};

export function pendingRecord(entry: Pending): RecordPreview | undefined {
  const value = entry.payload;
  if (entry.issue || value.kind !== "recordCreate") return;
  const at = new Date(entry.queuedAt).toISOString();
  return {
    id: value.id,
    body: value.body,
    occurredOn: value.occurredOn ?? null,
    archived: false,
    triaged: value.triaged ?? true,
    remindOnHome: value.remindOnHome ?? false,
    source: "user",
    refs: value.refs ?? [],
    reviewPeriod: value.reviewPeriod ?? null,
    links: value.links ?? [],
    createdAt: at,
    updatedAt: at,
    deletedAt: null,
    revision: 0,
  };
}

export function localEdit(record: RecordPreview, pending: Pending[]) {
  for (const { payload, issue } of pending) {
    if (issue || !("id" in payload) || payload.id !== record.id) continue;
    if (payload.kind === "recordUpdate")
      record = {
        ...record,
        ...(payload.fields.body !== undefined && {
          excerpt: undefined,
          truncated: false,
        }),
        ...payload.fields,
      };
    if (payload.kind === "recordLink") {
      const links = record.links.filter(
        ({ itemId }) => itemId !== payload.itemId,
      );
      if (payload.role)
        links.push({ itemId: payload.itemId, role: payload.role });
      record = { ...record, links };
    }
    if (payload.kind === "recordOrganize")
      record = { ...record, triaged: true };
    if (payload.kind === "recordTrash")
      record = { ...record, deletedAt: "pending" };
    if (payload.kind === "recordRestore")
      record = { ...record, deletedAt: null };
  }
  return record;
}

export function archiveCommand({
  id,
  archived,
}: Pick<PlannerRecord, "id" | "archived">) {
  return {
    kind: "recordUpdate" as const,
    id,
    fields: { archived: !archived },
    base: { archived },
  };
}

function relationLabel(record: RecordPreview, itemId: string) {
  const link = record.links.find((link) => link.itemId === itemId);
  if (!link) return "子事项记录";
  return link.role === "source" ? "来源记录" : "关联记录";
}

export const treeFoldKeys = {
  sidebar: "workspace-sidebar-records-folded",
  main: "workspace-tree-records-folded",
};

export function useTreeRecords(
  open: (recordId: string, itemId: string) => void,
  compact = false,
) {
  const { recordCounts, settings } = useWorkspace();
  const scope = visibleRecords(settings);
  function countFor(id: string) {
    const counts = recordCounts[id];
    if (!scope || !counts) return 0;
    return scope === "all" ? counts.active + counts.archived : counts[scope];
  }
  const key = compact ? treeFoldKeys.sidebar : treeFoldKeys.main;
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem(key) === "true";
    } catch {
      return false;
    }
  });
  const [exceptions, setExceptions] = useState(new Set<string>());
  const folded = (id: string) => collapsed !== exceptions.has(id);

  function toggleAll() {
    setCollapsed(!collapsed);
    setExceptions(new Set());
    try {
      localStorage.setItem(key, String(!collapsed));
    } catch {
      // Keep folding available without browser storage.
    }
  }

  const FoldIcon = collapsed ? ChevronsUpDown : ChevronsDownUp;
  const controls = (
    <div
      className="tree-record-controls"
      role="group"
      aria-label="事项树记录显示"
    >
      <ArchiveToggle />
      <button
        type="button"
        className="button quiet"
        onClick={toggleAll}
        disabled={!scope}
        title={collapsed ? "展开全部记录" : "折叠全部记录"}
      >
        <FoldIcon aria-hidden="true" />
        {collapsed ? "展开记录" : "折叠记录"}
      </button>
    </div>
  );
  const timezone =
    settings.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  function toggle(item: Item) {
    const count = countFor(item.id);
    if (!count) return null;
    return (
      <button
        type="button"
        className="tree-record-toggle"
        aria-expanded={!folded(item.id)}
        title={folded(item.id) ? "展开记录" : "收起记录"}
        aria-label={item.title + " 的关联记录 " + count + " 条"}
        onClick={() =>
          setExceptions((prev) => {
            const next = new Set(prev);
            if (!next.delete(item.id)) next.add(item.id);
            return next;
          })
        }
      >
        <ChevronDown aria-hidden="true" />
        记录 {count}
      </button>
    );
  }
  function list(item: Item, depth = 0) {
    if (!scope || folded(item.id) || !countFor(item.id)) return null;
    return (
      <div
        className={
          "tree-record-list tree-extra depth-" + Math.min(depth + 1, 4)
        }
        role="group"
        aria-label={item.title + " 的关联记录"}
      >
        <Records
          key={item.id}
          scope={scope}
          direct
          compact={compact}
          itemId={item.id}
          timezone={timezone}
          open={(id) => open(id, item.id)}
        />
      </div>
    );
  }
  return { controls, toggle, list };
}

export function ReadingBody({ preview }: { preview: RecordPreview }) {
  const { seen, ref } = useNearby();
  const resource = useResource<PlannerRecord>(
    preview.truncated && seen ? "/records/" + preview.id : null,
    preview.revision,
  );
  return (
    <div
      className="linked-body markdown"
      ref={preview.truncated ? ref : undefined}
    >
      <ReactMarkdown skipHtml>
        {resource.data?.body ?? preview.body}
      </ReactMarkdown>
      {resource.error ? (
        <button className="button quiet" onClick={resource.retry}>
          无法读取全文，重试
        </button>
      ) : (
        resource.loading && <span role="status">正在读取全文…</span>
      )}
    </div>
  );
}

function LinkedRows({
  compact,
  itemId,
  rows,
  open,
  timezone,
}: {
  itemId: string;
  rows: RecordPreview[];
  compact: boolean;
  open: (id: string) => void;
  timezone: string;
}) {
  const { settings, pending } = useWorkspace();
  const [menu, setMenu] = useState("");
  function save(move: Placement | null) {
    setMenu("");
    void workspace.enqueue({ kind: "settings", recordOrder: { itemId, move } });
  }
  const sort = useSort((move) => {
    if (rearrange(ordered, move, (r) => r.id) !== ordered) save(move);
  });
  const order = settings.recordOrders?.[itemId];
  const rank = new Map(order?.map((id, i) => [id, i]));
  const saved = order
    ? rows.toSorted((a, b) => (rank.get(a.id) ?? -1) - (rank.get(b.id) ?? -1))
    : rows;
  const ordered = pending.reduce((list, entry) => {
    const order =
      entry.payload.kind === "settings" &&
      !entry.issue &&
      entry.payload.recordOrder;
    return order && order.itemId === itemId && order.move
      ? rearrange(list, order.move, (r) => r.id)
      : list;
  }, saved);
  const ids = ordered.map((r) => r.id);
  return (
    <>
      {ordered.map((record) => {
        const title = recordHeading(record.body);
        const excerpt = record.body.trim().slice(title.length).trim();
        return (
          <div key={record.id} {...sort.row(record.id)} className="linked-row">
            <button
              type="button"
              className="record-row"
              aria-label={compact ? undefined : "查看记录详情 " + title}
              onClick={() => open(record.id)}
            >
              {compact && <span className="record-title">{title}</span>}
              {compact && excerpt && (
                <span className="record-excerpt">{excerpt.slice(0, 180)}</span>
              )}
              <span className="record-meta">
                {prettyDate(
                  record.occurredOn ??
                    localDay(new Date(record.createdAt), timezone),
                )}{" "}
                {!compact && " · " + relationLabel(record, itemId)}
                {record.archived
                  ? " · 已封存"
                  : record.remindOnHome
                    ? " · 首页提醒"
                    : ""}
                {record.source === "agent" && " · Agent"}
                {!compact && <span className="record-open">详情 ›</span>}
              </span>
            </button>
            {ids.length > 1 && (
              <button
                type="button"
                {...sort.handle(ids, record.id)}
                title="拖动排序，点按调整位置"
                aria-label={"调整记录顺序 " + title}
                aria-expanded={menu === record.id}
                onClick={() => setMenu(menu === record.id ? "" : record.id)}
              >
                <GripVertical />
              </button>
            )}
            {menu === record.id && (
              <MoveActions ids={ids} id={record.id} move={save} />
            )}
            {!compact && <ReadingBody preview={record} />}
          </div>
        );
      })}
      {settings.recordOrders?.[itemId] && (
        <button className="text-button" onClick={() => save(null)}>
          恢复时间顺序
        </button>
      )}
    </>
  );
}

function reminderDate(day: string, today: string) {
  if (day === today) return "今天";
  return prettyDate(
    day,
    day.slice(0, 4) === today.slice(0, 4) ? { year: undefined } : {},
  );
}

export function Records({
  reminders,
  scope,
  itemId,
  timezone,
  open,
  direct = false,
  compact = false,
  empty = true,
}: {
  scope: RecordScope;
  reminders?: { today: string; expanded: boolean; toggle: () => void };
  itemId?: string;
  timezone: string;
  open: (id: string) => void;
  direct?: boolean;
  compact?: boolean;
  empty?: boolean;
}) {
  const state = useWorkspace();

  const { seen, ref } = useNearby();
  const limit = itemId ? 8 : 25;
  const params = new URLSearchParams({
    scope,

    limit: String(limit),
  });
  if (itemId) params.set("item", itemId);
  if (direct) params.set("direct", "1");
  const resource = useStream<RecordPage>(
    direct && !seen ? null : "/records?" + params,
    direct && itemId ? (state.recordRevisions[itemId] ?? 0) : state.revision,
    limit,
  );
  const fromServer = resource.data?.rows ?? [];
  const drafts = state.pending
    .flatMap((entry) => pendingRecord(entry) ?? [])
    .filter((record) => !fromServer.some((row) => row.id === record.id))
    .filter(
      (record) =>
        !itemId || record.links.some((link) => link.itemId === itemId),
    );
  const list = [...drafts, ...fromServer]
    .map((r) => localEdit(r, state.pending))
    .filter((record) => {
      if (direct && !record.links.some((link) => link.itemId === itemId))
        return false;
      if (scope === "trash") return !!record.deletedAt;
      if (record.deletedAt) return false;
      if (scope !== "all" && record.archived !== (scope === "archived"))
        return false;
      if (scope === "inbox") return !record.triaged;
      if (scope === "home") return record.remindOnHome;
      return true;
    });
  const days = Map.groupBy(direct || reminders ? [] : list, ({ createdAt }) =>
    localDay(new Date(createdAt), timezone),
  );
  const renderRows = (records: RecordPage["rows"]) =>
    records.map((record) => (
      <article key={record.id}>
        <button
          className="record-row"
          aria-label={"查看记录详情 " + recordHeading(record.body)}
          onClick={() => open(record.id)}
        >
          <span className="record-open">详情</span>
          <span className="record-meta">
            {itemId ? relationLabel(record, itemId) : "记录"}
            {record.source === "agent" && " · Agent"}
            {record.occurredOn && ` · 发生于 ${record.occurredOn}`}
            {record.archived
              ? " · 已封存"
              : record.remindOnHome && " · 首页提醒"}
            {state.syncing.has(record.id) && " · 待同步"}
          </span>
        </button>
        <ReadingBody preview={record} />
      </article>
    ));
  const content = (
    <div className="record-list" ref={direct ? ref : undefined}>
      {resource.error && (
        <button type="button" className="button quiet" onClick={resource.retry}>
          无法读取记录，重试
        </button>
      )}
      {resource.loading && !list.length && scope !== "home" && (
        <p role="status" className="muted">
          正在读取记录…
        </p>
      )}
      {!list.length && resource.data && empty && (
        <Empty>这里暂时没有记录。</Empty>
      )}
      {reminders ? (
        list.map((record) => {
          const created = localDay(new Date(record.createdAt), timezone);
          const title = recordHeading(record.body);
          return (
            <button
              key={record.id}
              className="reminder-row"
              onClick={() => open(record.id)}
            >
              <NotebookPen aria-hidden />
              <span>
                <span className="reminder-title">{title}</span>
                {record.occurredOn && (
                  <span className="record-meta">
                    发生于 {reminderDate(record.occurredOn, reminders.today)}
                  </span>
                )}
                {record.source === "agent" && (
                  <span className="record-meta">Agent</span>
                )}
                {state.syncing.has(record.id) && (
                  <span className="pending-label">待同步</span>
                )}
              </span>
              <time dateTime={created} title={"记录于 " + prettyDate(created)}>
                {reminderDate(created, reminders.today)}记录
              </time>
              <ChevronRight aria-hidden />
            </button>
          );
        })
      ) : direct && itemId ? (
        <LinkedRows
          compact={compact}
          itemId={itemId}
          rows={list}
          open={open}
          timezone={timezone}
        />
      ) : (
        [...days].map(([day, records]) => (
          <section key={day} className="record-day">
            <h3>{prettyDate(day)}</h3>
            {renderRows(records)}
          </section>
        ))
      )}
      {resource.tail}
    </div>
  );
  if (!reminders) return content;
  if (!list.length && !resource.tail && !resource.error) return null;
  const remaining = resource.data ? resource.data.total - fromServer.length : 0;
  return (
    <Section
      title="随想提醒"
      count={list.length + remaining}
      open={reminders.expanded}
      toggle={reminders.toggle}
    >
      {content}
    </Section>
  );
}

export function RelatedRecords({
  item,
  timezone,
  open,
}: {
  item: Item;
  timezone: string;
  open: (id: string) => void;
}) {
  const [adding, setAdding] = useState(false);
  const scope = visibleRecords(useWorkspace().settings);
  return (
    <section className="detail-section">
      <div className="field-heading">
        <h3>相关记录</h3>
      </div>
      {adding ? (
        <Capture recordFor={item.id} onAdded={() => setAdding(false)} />
      ) : (
        <button className="button quiet" onClick={() => setAdding(true)}>
          记一笔
        </button>
      )}
      {scope && (
        <Records
          scope={scope}
          itemId={item.id}
          timezone={timezone}
          open={open}
          empty={false}
        />
      )}
    </section>
  );
}

export function RecordDetail({
  id,
  timezone,
  close,
  openItem,
  openRecord,
}: {
  id: string;
  timezone: string;
  close: () => void;
  openItem: (id: string) => void;
  openRecord: (id: string) => void;
}) {
  const state = useWorkspace();
  const resource = useResource<RecordDetails>(
    "/records/" + encodeURIComponent(id),
    state.revision,
  );
  const pending = state.pending.find(
    (entry) => entry.payload.kind === "recordCreate" && entry.payload.id === id,
  );
  const fetched = resource.data ?? (pending && pendingRecord(pending));
  const record = fetched && localEdit(fetched, state.pending);
  const [reminder, setReminder] = useOptimistic(record?.remindOnHome ?? false);
  const [edit, setEdit] = useState<{
    body: string;
    occurredOn: string;
    original: PlannerRecord;
  }>();
  const [link, setLink] = useState("");
  const [derive, setDerive] = useState<string>();
  const [parent, setParent] = useState("");
  const [discard, setDiscard] = useState<"close" | "cancel">();
  function stopEditing(action: "close" | "cancel") {
    if (
      edit &&
      (edit.body !== edit.original.body ||
        edit.occurredOn !== (edit.original.occurredOn ?? ""))
    ) {
      setDiscard(action);
    } else if (action === "close") close();
    else setEdit(undefined);
  }
  const [deleting, setDeleting] = useState(false);
  const [copySource, setCopySource] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const choices = link.trim()
    ? [...state.items.values()]
        .filter(
          (item) =>
            !item.deletedAt &&
            (item.title + " " + pathText(item, state.items))
              .toLowerCase()
              .includes(link.trim().toLowerCase()),
        )
        .slice(0, 12)
    : [];
  async function send(payload: Parameters<typeof workspace.enqueue>[0]) {
    setSaving(true);
    const ok = await workspace.enqueue(payload);
    setSaving(false);
    setError(ok ? "" : labels.messages.storageFailed);
    return ok;
  }
  return (
    <aside className="inspector" aria-label="记录详情">
      <header className="inspector-header">
        <h2 className="detail-heading">记录</h2>
        <button
          className="icon-button mobile-focus"
          aria-label="关闭记录"
          disabled={saving}
          onClick={() => stopEditing("close")}
        >
          <X />
        </button>
      </header>
      {!record &&
        (resource.error ? (
          <button className="button quiet" onClick={resource.retry}>
            找不到该记录，重试
          </button>
        ) : (
          <p className="delayed-status" role="status">
            正在读取记录…
          </p>
        ))}
      {record && (
        <>
          <p className="record-meta">
            {record.source === "agent" ? "Agent 生成" : "录入"} ·{" "}
            {localDay(new Date(record.createdAt), timezone)}
            {record.occurredOn && " · 发生于 " + record.occurredOn}
            {record.reviewPeriod &&
              ` · 回顾 ${record.reviewPeriod.from} 至 ${record.reviewPeriod.to}`}
            {state.syncing.has(id) && " · 待同步"}
          </p>
          <section className="detail-section">
            {edit ? (
              <form
                onSubmit={async (event) => {
                  event.preventDefault();
                  if (!edit.body.trim() || edit.body.length > 100_000) {
                    setError("请输入 1 至 100,000 个字符。");
                    return;
                  }
                  const fields = {
                    body: edit.body,
                    occurredOn: edit.occurredOn || null,
                  };
                  const base = {
                    body: edit.original.body,
                    occurredOn: edit.original.occurredOn,
                  };
                  if (await send({ kind: "recordUpdate", id, fields, base }))
                    setEdit(undefined);
                }}
              >
                <label className="form-label">
                  正文
                  <textarea
                    data-dialog-focus
                    autoFocus
                    readOnly={saving}
                    rows={9}
                    value={edit.body}
                    onChange={(event) =>
                      setEdit({ ...edit, body: event.target.value })
                    }
                  />
                </label>
                <label className="form-label">
                  发生日期
                  <input
                    type="date"
                    readOnly={saving}
                    value={edit.occurredOn}
                    onChange={(event) =>
                      setEdit({ ...edit, occurredOn: event.target.value })
                    }
                  />
                </label>
                <div className="detail-actions">
                  <button className="button primary" disabled={saving}>
                    保存
                  </button>
                  <button
                    type="button"
                    className="button quiet"
                    disabled={saving}
                    onClick={() => stopEditing("cancel")}
                  >
                    取消
                  </button>
                </div>
              </form>
            ) : (
              <>
                <div className="markdown record-body">
                  <ReactMarkdown skipHtml>{record.body}</ReactMarkdown>
                </div>
                {!record.deletedAt && (
                  <div className="detail-actions">
                    <button
                      className="button quiet"
                      onClick={() =>
                        setEdit({
                          body: record.body,
                          occurredOn: record.occurredOn ?? "",
                          original: record,
                        })
                      }
                    >
                      编辑
                    </button>
                    <button
                      className="button quiet"
                      onClick={async () => {
                        try {
                          if (navigator.clipboard) {
                            await navigator.clipboard.writeText(record.body);
                            workspace.feedback("已复制 Markdown");
                            return;
                          }
                        } catch {
                          // The raw text stays selectable if clipboard access is denied.
                        }
                        setCopySource(true);
                      }}
                    >
                      复制 Markdown
                    </button>
                  </div>
                )}
                {copySource && (
                  <label className="form-label">
                    已选中 Markdown 原文，可直接复制
                    <textarea
                      readOnly
                      autoFocus
                      rows={8}
                      value={record.body}
                      onFocus={(event) => event.currentTarget.select()}
                    />
                  </label>
                )}
              </>
            )}
          </section>
          {!record.deletedAt && (
            <label className="record-reminder-choice">
              <input
                type="checkbox"
                checked={reminder}
                disabled={saving}
                onChange={(event) => {
                  const remindOnHome = event.target.checked;
                  startTransition(async () => {
                    setReminder(remindOnHome);
                    await send({
                      kind: "recordUpdate",
                      id,
                      fields: { remindOnHome },
                      base: { remindOnHome: record.remindOnHome },
                    });
                  });
                }}
              />
              {record.archived ? "解除封存后在首页提醒" : "在首页提醒"}
            </label>
          )}
          {!!resource.data?.sources?.length && (
            <section className="detail-section">
              <h3>来源</h3>
              {resource.data.sources.map((source) => (
                <div className="record-link" key={source.type + source.id}>
                  {source.status === "unavailable" ? (
                    <span>来源已不可用</span>
                  ) : (
                    <button
                      className="text-button"
                      onClick={() =>
                        source.type === "item"
                          ? openItem(source.id)
                          : openRecord(source.id)
                      }
                    >
                      {source.title}
                    </button>
                  )}
                  {source.status === "edited" && (
                    <span className="muted">来源已编辑</span>
                  )}
                </div>
              ))}
            </section>
          )}
          {!record.deletedAt ? (
            <section className="detail-section">
              <h3>关联事项</h3>
              {record.links.map(({ itemId, role }) => (
                <div className="record-link" key={itemId}>
                  <button
                    className="text-button"
                    onClick={() => openItem(itemId)}
                  >
                    {state.items.get(itemId)?.title ?? "查看关联事项"}
                  </button>
                  {role === "source" && <span className="muted">派生</span>}
                  <button
                    className="button quiet"
                    onClick={() =>
                      void send({ kind: "recordLink", id, itemId, role: null })
                    }
                  >
                    清除关联
                  </button>
                </div>
              ))}
              <label className="form-label">
                关联已有事项
                <input
                  value={link}
                  placeholder="搜索事项…"
                  onFocus={() => void workspace.loadAll()}
                  onChange={(e) => setLink(e.target.value)}
                />
              </label>
              {choices.map((item) => (
                <button
                  key={item.id}
                  className="search-pick"
                  onClick={async () => {
                    if (
                      await send({
                        kind: "recordLink",
                        id,
                        itemId: item.id,
                        role: "related",
                      })
                    )
                      setLink("");
                  }}
                >
                  {item.title}
                  <small>{pathText(item, state.items)}</small>
                </button>
              ))}
              {derive !== undefined && (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const titles = derive
                      .split("\n")
                      .map((line) => line.trim())
                      .filter(Boolean);
                    if (!titles.length || titles.length > 30) {
                      setError("请输入 1 至 30 行事项标题。");
                      return;
                    }
                    if (
                      await send({
                        kind: "recordOrganize",
                        id,
                        links: [],
                        create: titles.map((title) => ({
                          kind: "create",
                          id: uuid(),
                          title,
                          parentId: parent || null,
                          attention: "none",
                        })),
                      })
                    )
                      setDerive(undefined);
                  }}
                >
                  <label className="form-label">
                    事项标题（每行一项）
                    <textarea
                      rows={4}
                      value={derive}
                      onChange={(e) => setDerive(e.target.value)}
                    />
                  </label>
                  <label className="form-label">
                    归属
                    <select
                      value={parent}
                      onChange={(e) => setParent(e.target.value)}
                    >
                      <option value="">根层</option>
                      {[...state.items.values()]
                        .filter(
                          (i) =>
                            !i.parentId &&
                            !i.deletedAt &&
                            !i.endedAt &&
                            !i.recurrence,
                        )
                        .map((i) => (
                          <option key={i.id} value={i.id}>
                            {i.title}
                          </option>
                        ))}
                    </select>
                  </label>
                  <div className="detail-actions">
                    <button className="button primary" disabled={saving}>
                      创建并关联
                    </button>
                    <button
                      type="button"
                      className="button quiet"
                      onClick={() => setDerive(undefined)}
                    >
                      取消
                    </button>
                  </div>
                </form>
              )}
              <div className="detail-actions">
                <button
                  className="button quiet"
                  disabled={saving}
                  onClick={() => void send(archiveCommand(record))}
                >
                  {record.archived ? "解除封存" : "封存记录"}
                </button>
                {derive === undefined && (
                  <button
                    className="button quiet"
                    onClick={() => {
                      void workspace.loadAll();
                      setDerive(recordHeading(record.body));
                    }}
                  >
                    拆成事项
                  </button>
                )}
                <button
                  className="button quiet"
                  onClick={() =>
                    void send({
                      kind: "recordUpdate",
                      id,
                      fields: { triaged: !record.triaged },
                      base: { triaged: record.triaged },
                    })
                  }
                >
                  {record.triaged ? "标为待整理" : "标为已整理"}
                </button>
              </div>
            </section>
          ) : null}
          {!edit && (
            <footer className="detail-footer">
              {record.deletedAt ? (
                <>
                  <button
                    className="button quiet"
                    onClick={() => void send({ kind: "recordRestore", id })}
                  >
                    恢复
                  </button>
                  <button
                    className="button quiet destructive"
                    onClick={() => setDeleting(true)}
                  >
                    永久删除
                  </button>
                </>
              ) : (
                <button
                  className="button quiet destructive"
                  onClick={async () => {
                    if (await send({ kind: "recordTrash", id })) close();
                  }}
                >
                  移入回收站
                </button>
              )}
            </footer>
          )}
          {error && (
            <p className="field-error" role="alert">
              {error}
            </p>
          )}
          {discard && (
            <Confirm
              title="放弃修改"
              text="未保存的正文和发生日期将丢失。"
              action="放弃修改"
              danger
              close={() => setDiscard(undefined)}
              confirm={() => {
                if (discard === "close") close();
                else {
                  setEdit(undefined);
                  setDiscard(undefined);
                }
              }}
            />
          )}
          {deleting && (
            <Confirm
              title="永久删除记录"
              text={<p>这条记录将无法从回收站恢复。</p>}
              action="永久删除"
              danger
              close={() => setDeleting(false)}
              confirm={async () => {
                if (await send({ kind: "recordPermanent", id })) close();
                setDeleting(false);
              }}
            />
          )}
        </>
      )}
    </aside>
  );
}
