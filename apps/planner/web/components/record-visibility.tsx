import { startTransition, useOptimistic } from "react";
import { useWorkspace, workspace } from "../workspace.ts";

function VisibilitySwitch({
  field,
  label,
}: {
  field: "showRecords" | "showArchived";
  label: string;
}) {
  const { settings, pending } = useWorkspace();
  const queued = pending.reduce(
    (value, entry) =>
      !entry.issue && entry.payload.kind === "settings"
        ? (entry.payload[field] ?? value)
        : value,
    settings[field] ?? field === "showRecords",
  );
  const [checked, setChecked] = useOptimistic(queued);
  return (
    <label>
      <input
        type="checkbox"
        role="switch"
        checked={checked}
        onChange={() =>
          startTransition(async () => {
            setChecked(!checked);
            await workspace.enqueue({ kind: "settings", [field]: !checked });
          })
        }
      />
      {label}
    </label>
  );
}

export function RecordVisibility() {
  return (
    <div className="setting-row">
      <div>
        <strong>记录显示</strong>
        <small>应用于事项、搜索和回顾。随想记可单独查看。</small>
      </div>
      <div className="record-visibility">
        <VisibilitySwitch field="showRecords" label="显示记录" />
        <VisibilitySwitch field="showArchived" label="显示封存" />
      </div>
    </div>
  );
}
