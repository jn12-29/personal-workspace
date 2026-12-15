import type { Route } from "../../planner/web/app.tsx";
export type Panel = "projects" | "planner" | "knowledge" | "";
export interface Layout {
  tabs: string[];
  current: string;
  other: string;
  ratio: number;
  sidebar?: number;
  reversed: boolean;
  parents: Record<string, string | null>;
  panel: Panel;
}
export const initial: Layout = {
  tabs: ["home"],
  current: "home",
  other: "",
  ratio: 50,
  reversed: false,
  parents: {},
  panel: "",
};
export const note = (id = "") => "knowledge/" + id;
export function plan({ view, item, focus, record, journalScope }: Route) {
  const q = new URLSearchParams({ view });
  if (item) q.set("item", item);
  if (focus) q.set("focus", focus);
  if (record) q.set("record", record);
  if (view === "inbox" && journalScope && journalScope !== "active")
    q.set("filter", journalScope === "inbox" ? "pending" : "archived");
  return "planner?" + q;
}
export function panelFor(key: string): Panel {
  return key.startsWith("planner?")
    ? "planner"
    : key.startsWith("knowledge/")
      ? "knowledge"
      : "";
}
export function select(l: Layout, key: string): Layout {
  const tabs = l.tabs.includes(key) ? l.tabs : [...l.tabs, key];
  const other = l.other === key ? l.current : l.other;
  return {
    ...l,
    tabs,
    current: key,
    reversed: l.other === key ? !l.reversed : l.reversed,
    other,
    panel: l.panel === "projects" ? l.panel : panelFor(key),
  };
}
export function close(l: Layout, key: string): Layout {
  const tabs = l.tabs.filter((x) => x !== key);
  if (!tabs.length) return initial;
  if (key !== l.current)
    return { ...l, tabs, other: l.other === key ? "" : l.other };
  return select(
    { ...l, tabs, other: "" },
    l.other || tabs[Math.max(0, l.tabs.indexOf(key) - 1)],
  );
}
export function split(l: Layout): Layout {
  if (l.other) return { ...l, other: "", reversed: false };
  const other =
    l.tabs.filter((t) => t !== l.current).at(-1) ??
    (l.current === "home" ? plan({ view: "plan" }) : "home");
  return {
    ...l,
    reversed: false,
    tabs: l.tabs.includes(other) ? l.tabs : [...l.tabs, other],
    other,
  };
}
