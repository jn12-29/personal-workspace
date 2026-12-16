import { MoveActions } from "../../../packages/ui/move-actions.tsx";
import { useSort, rearrange } from "../../../packages/ui/sort.ts";
import { useState, useRef, useEffect } from "react";
import {
  GripVertical,
  Link2,
  Folder,
  ChevronRight,
  FileText,
  X,
  Unlink,
  ArrowUpRight,
} from "lucide-react";
import {
  type Item,
  type ProjectLink,
  active,
} from "../../planner/shared/model.ts";
import { childrenByParent, pathText } from "../../planner/web/selectors.ts";
import { workspace } from "../../planner/web/workspace.ts";
import type { Row } from "../../knowledge/web/client.ts";
import { useTreeRecords } from "../../planner/web/components/records.tsx";
import { plan } from "./layout.ts";
export type Target = { project: string; note: string; parent?: string | null };
export interface Data {
  items: ReadonlyMap<string, Item>;
  notes: Row[];
  links: ProjectLink[];
  open: (key: string) => void;
  openBranch: (id: string, parent: string | null) => void;
  manage: (target: Target) => void;
}
export const project = (focus: string) => plan({ view: "tree", focus });
export function ProjectTree({
  data,
  linkedOnly,
}: {
  data: Data;
  linkedOnly: boolean;
}) {
  const { items, links, notes, open, manage } = data;
  const groups = childrenByParent(items);
  const records = useTreeRecords(
    (record, focus) => open(plan({ view: "tree", focus, record })),
    true,
  );
  const sort = useSort((move) => {
    setMoving("");
    const item = items.get(move.id),
      target = items.get(move.target);
    if (!item || !target || item.parentId !== target.parentId) return;
    const siblings = (groups.get(item.parentId) ?? []).filter(active);
    const next = rearrange(siblings, move, (i) => i.id);
    if (next === siblings) return;
    void workspace.enqueue({
      kind: "move",
      id: item.id,
      parentId: item.parentId,
      order: "tree",
      beforeId: next[next.indexOf(item) + 1]?.id ?? null,
    });
  });
  const [moving, setMoving] = useState("");
  const [fold, setFold] = useState<string[]>([]);
  function tree(parent: string | null, depth: number): React.ReactNode {
    const siblings = groups.get(parent) ?? [];
    const ids = siblings.filter(active).map((item) => item.id);
    return siblings.map((item) => {
      const id = item.id,
        edges = links.filter((l) => l.project === id),
        children = groups.get(id) ?? [];
      if (!active(item) && !edges.length && !children.length) return null;
      const movable = active(item) && ids.length > 1;
      const expanded = !fold.includes(id),
        canExpand = children.length > 0 || (linkedOnly && edges.length > 0);
      return (
        <div key={id}>
          <div
            {...(movable ? sort.row(id, parent ?? "") : {})}
            className="project-row"
            style={{ paddingLeft: Math.min(depth, 4) * 10 }}
          >
            <button
              disabled={!canExpand}
              aria-label={
                canExpand ? (expanded ? "收起" : "展开") + item.title : "事项"
              }
              aria-expanded={canExpand ? expanded : undefined}
              onClick={() =>
                setFold(expanded ? [...fold, id] : fold.filter((x) => x !== id))
              }
            >
              {canExpand ? <ChevronRight /> : <Folder />}
            </button>
            <button
              className="name"
              title={item.title}
              onClick={() => open(project(id))}
            >
              {item.title}
            </button>
            {!linkedOnly && records.toggle(item)}
            {linkedOnly && (
              <button
                title="关联知识节点"
                aria-label={"关联知识节点 " + item.title}
                onClick={() => manage({ project: id, note: "" })}
              >
                <Link2 />
              </button>
            )}
            {movable && (
              <button
                {...sort.handle(ids, id)}
                title="拖动调整同级顺序"
                aria-label={"调整事项顺序 " + item.title}
                aria-expanded={moving === id}
                onClick={() => setMoving(moving === id ? "" : id)}
              >
                <GripVertical />
              </button>
            )}
          </div>
          {movable && moving === id && (
            <MoveActions ids={ids} id={id} move={sort.move} />
          )}
          {!linkedOnly && records.list(item)}
          {expanded && (
            <>
              {linkedOnly &&
                edges.map((l) => (
                  <button
                    key={l.note + ":" + l.parent}
                    style={{ paddingLeft: depth * 13 + 27 }}
                    className="node"
                    onClick={() => data.openBranch(l.note, l.parent)}
                  >
                    <FileText />
                    <span>
                      {notes.find((n) => n.id === l.note)?.title ??
                        "不可用的笔记"}
                    </span>
                  </button>
                ))}
              {tree(id, depth + 1)}
            </>
          )}
        </div>
      );
    });
  }
  return (
    <div className="projects">
      {!linkedOnly && records.controls}
      {tree(null, 0)}
      {!groups.get(null)?.length && (
        <button className="node" onClick={() => open(plan({ view: "tree" }))}>
          在规划中新建事项 <ArrowUpRight />
        </button>
      )}
    </div>
  );
}
export function Links({
  target,
  data,
  dismiss,
}: {
  target: Target;
  data: Data;
  dismiss: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current!.showModal();
  }, []);
  const { items, notes, links, open } = data;
  const [pid, setPid] = useState(target.project),
    [branch, setBranch] = useState(
      target.parent === undefined ? "" : target.note + ":" + target.parent,
    ),
    [busy, wait] = useState(false),
    [error, fail] = useState(false);
  const titles = new Map(notes.map((n) => [n.id, n.title]));
  const projects = [...items.values()].filter((x) => !x.deletedAt);
  const branches = notes.flatMap((n) =>
    n.branches.map((b) => ({
      id: n.id,
      parent: b.parent,
      key: n.id + ":" + b.parent,
      title:
        (b.parent ? (titles.get(b.parent) ?? "根目录") : "根目录") +
        " / " +
        n.title,
    })),
  );
  const options = branches.filter((b) => !target.note || target.note === b.id);
  const chosen =
    options.find((b) => b.key === branch) ??
    (options.length === 1 ? options[0] : undefined);
  const matching = links.filter((l) =>
    target.project ? l.project === target.project : l.note === target.note,
  );
  const exists = links.some(
    (l) =>
      l.project === pid && l.note === chosen?.id && l.parent === chosen?.parent,
  );
  async function update(link: ProjectLink, connected: boolean) {
    if (busy) return;
    wait(true);
    const ok = await workspace.enqueue({
      kind: "settings",
      link: { target: link, connected },
    });
    wait(false);
    if (ok) dismiss();
    else fail(true);
  }
  return (
    <dialog className="links" ref={ref} onClose={dismiss} aria-label="项目关联">
      <header>
        <Link2 />
        <strong>项目关联</strong>
        <button onClick={dismiss} aria-label="关闭关联">
          <X />
        </button>
      </header>
      {error && <p role="alert">关联未保存，请重试。</p>}
      {target.project ? (
        <p>规划事项 · {items.get(target.project)?.title}</p>
      ) : (
        <label>
          规划事项
          <select value={pid} onChange={(e) => setPid(e.target.value)}>
            <option value="">选择项目</option>
            {projects.map((i) => (
              <option key={i.id} value={i.id}>
                {[pathText(i, items), i.title].filter(Boolean).join(" / ")}
              </option>
            ))}
          </select>
        </label>
      )}
      {options.length === 1 ? (
        <p>知识节点 · {chosen?.title}</p>
      ) : (
        <label>
          知识节点
          <select
            value={chosen?.key ?? ""}
            onChange={(e) => setBranch(e.target.value)}
          >
            <option value="">选择笔记及归属</option>
            {options.map((b) => (
              <option value={b.key} key={b.key}>
                {b.title}
              </option>
            ))}
          </select>
        </label>
      )}
      <button
        className="accent"
        disabled={busy || !pid || !chosen || exists}
        onClick={() =>
          chosen &&
          update({ project: pid, note: chosen.id, parent: chosen.parent }, true)
        }
      >
        {exists ? "已关联" : "建立关联"}
      </button>
      {matching.length > 0 && <h3>已有关联</h3>}
      {matching.map((l) => (
        <div className="edge" key={l.project + l.note + l.parent}>
          <button
            onClick={() => {
              if (target.project) data.openBranch(l.note, l.parent);
              else open(project(l.project));
              dismiss();
            }}
          >
            {target.project
              ? (branches.find((b) => b.id === l.note && b.parent === l.parent)
                  ?.title ??
                notes.find((n) => n.id === l.note)?.title ??
                "不可用的笔记")
              : (items.get(l.project)?.title ?? "不可用的项目")}
            <ArrowUpRight />
          </button>
          <button
            disabled={busy}
            title="解除关联"
            aria-label="解除关联"
            onClick={() => update(l, false)}
          >
            <Unlink />
          </button>
        </div>
      ))}
    </dialog>
  );
}
