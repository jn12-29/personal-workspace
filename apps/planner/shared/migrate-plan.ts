// Used only when upgrading stored items, commands and review drafts.
function attention(value: unknown) {
  if (value === "now") return "pinned";
  if (value === "next" || value === "later") return "none";
  return value;
}

export function migratePlan(value: unknown) {
  if (!value || typeof value !== "object") return;
  const record = value as Record<string, unknown>;
  if ("attention" in record) record.attention = attention(record.attention);
  if (record.key === "attention") {
    if ("value" in record) record.value = attention(record.value);
    if ("confirmedBase" in record)
      record.confirmedBase = attention(record.confirmedBase);
  }
  if (
    record.kind === "move" &&
    record.order === "attention" &&
    record.attention !== "inbox"
  ) {
    delete record.order;
    delete record.beforeId;
  }
  for (const child of Object.values(record)) migratePlan(child);
}

export function migratePlanJson(text: string) {
  const value = JSON.parse(text);
  migratePlan(value);
  return JSON.stringify(value);
}
