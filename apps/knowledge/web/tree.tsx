import React, { useState } from "react";
import { ChevronRight, FileText, Folder } from "lucide-react";
import { type Row, type Apply } from "./client.ts";
export function Tree({
  rows,
  active,
  open,
  apply,
  report,
}: {
  rows: Row[];
  active: string;
  open: (s: string) => void;
  apply: Apply;
  report: (s: string) => void;
}) {
  const [fold, setFold] = useState<Set<string>>(new Set()),
    [drag, setDrag] = useState<{ id: string; parent: string | null }>(),
    [over, setOver] = useState("");
  const byParent = new Map<string | null, { n: Row; order: number }[]>();
  for (const n of rows)
    if (!n.deleted)
      for (const b of n.branches) {
        const group = byParent.get(b.parent) ?? [];
        group.push({ n, order: b.order });
        byParent.set(b.parent, group);
      }
  for (const group of byParent.values())
    group.sort((a, b) => a.order - b.order || a.n.id.localeCompare(b.n.id));
  function branch(
    parent: string | null,
    path: string,
    depth: number,
  ): React.ReactNode {
    return byParent.get(parent)?.map(({ n, order }, i, list) => {
      const key = path + "/" + n.id,
        has = !!byParent.get(n.id)?.length,
        collapsed = fold.has(key) || (depth >= 3 && !fold.has("open" + key));
      return (
        <li key={key}>
          <div
            className={
              "tree-row " +
              (active === n.id ? "selected " : "") +
              (over === key + "inside" ? "drop" : "")
            }
            data-sort-axis="y"
            data-insert={
              over === key + "before"
                ? "before"
                : over === key + "after"
                  ? "after"
                  : undefined
            }
            draggable
            onDragStart={(e) => {
              setDrag({ id: n.id, parent });
              e.dataTransfer.setData("text/plain", n.id);
            }}
            onDragEnd={() => {
              setDrag(undefined);
              setOver("");
            }}
            onDragOver={(e) => {
              if (drag) {
                e.preventDefault();
                const rect = e.currentTarget.getBoundingClientRect(),
                  fraction = (e.clientY - rect.top) / rect.height;
                setOver(
                  drag.id === n.id
                    ? ""
                    : key +
                        (fraction < 0.25
                          ? "before"
                          : fraction > 0.75
                            ? "after"
                            : "inside"),
                );
              }
            }}
            onDrop={(e) => {
              if (!drag) return;
              e.preventDefault();
              setOver("");
              setDrag(undefined);
              if (n.id === drag.id) return;
              const box = e.currentTarget.getBoundingClientRect(),
                pct = (e.clientY - box.top) / box.height,
                inside = pct >= 0.25 && pct <= 0.75;
              const position =
                pct < 0.25
                  ? (order + (list[i - 1]?.order ?? order - 2048)) / 2
                  : (order + (list[i + 1]?.order ?? order + 2048)) / 2;
              apply([
                {
                  kind: "branch.move",
                  id: drag.id,
                  from: drag.parent,
                  parent: inside ? n.id : parent,
                  ...(inside ? {} : { order: position }),
                },
              ]).catch((e) => report(e.message));
            }}
          >
            {has ? (
              <button
                className="twisty"
                aria-label={(collapsed ? "展开 " : "折叠 ") + n.title}
                aria-expanded={!collapsed}
                onClick={() =>
                  setFold((current) => {
                    const next = new Set(current);
                    if (collapsed) {
                      next.delete(key);
                      next.add("open" + key);
                    } else next.add(key);
                    return next;
                  })
                }
              >
                <ChevronRight />
              </button>
            ) : (
              <span className="spacer" />
            )}
            <button
              className="tree-note"
              title={n.title}
              onClick={() => open(n.id)}
            >
              {has ? <Folder /> : <FileText />}
              <span>{n.title}</span>
            </button>
          </div>
          {has && !collapsed && <ul>{branch(n.id, key, depth + 1)}</ul>}
        </li>
      );
    });
  }
  return <ul className="tree">{branch(null, "", 0)}</ul>;
}
