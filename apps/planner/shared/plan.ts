import { addDays } from "./dates.ts";
import { active, byAttention, type DateField, type Item } from "./model.ts";

export const planDays = 7;

interface Entry {
  item: Item;
  field?: DateField;
  date: string;
  priority: number;
}

function entry(item: Item, today: string, end: string): Entry | undefined {
  if (!active(item)) return;
  const due = item.dueDate;
  const plan = item.lifecycle === "open" ? item.plannedDate : null;
  const follow = item.lifecycle === "waiting" ? item.followupDate : null;
  if (due && due <= today)
    return { item, field: "dueDate", date: due, priority: 0 };
  if (follow && follow <= today)
    return { item, field: "followupDate", date: follow, priority: 1 };
  if (plan && plan <= today)
    return { item, field: "plannedDate", date: plan, priority: 2 };
  if (due && due <= end && (!plan || due <= plan))
    return { item, field: "dueDate", date: due, priority: 3 };
  if (plan && plan <= end)
    return { item, field: "plannedDate", date: plan, priority: 3 };
  if (item.attention === "pinned") return { item, date: "", priority: 4 };
}

// Each item contributes only its most urgent relevant date.
export function planEntries(items: Iterable<Item>, today: string) {
  const end = addDays(today, planDays);
  const entries: Entry[] = [];
  for (const item of items) {
    const result = entry(item, today, end);
    if (result) entries.push(result);
  }
  return entries.sort(
    (a, b) =>
      Number(b.item.attention === "pinned") -
        Number(a.item.attention === "pinned") ||
      a.priority - b.priority ||
      a.date.localeCompare(b.date) ||
      Number(b.field === "dueDate") - Number(a.field === "dueDate") ||
      byAttention(a.item, b.item),
  );
}
