import { Archive, Check } from "lucide-react";
import { startTransition, useOptimistic } from "react";
import { useWorkspace, workspace } from "../workspace.ts";

function useVisibility(field: "showRecords" | "showArchived") {
  const { settings, pending } = useWorkspace();
  const queued = pending.reduce(
    (value, entry) =>
      !entry.issue && entry.payload.kind === "settings"
        ? (entry.payload[field] ?? value)
        : value,
    settings[field] ?? field === "showRecords",
  );
  const [checked, setChecked] = useOptimistic(queued);
  function toggle() {
    startTransition(async () => {
      setChecked(!checked);
      await workspace.enqueue({ kind: "settings", [field]: !checked });
    });
  }
  return { checked, toggle };
}

export function ArchiveToggle() {
  const { checked, toggle } = useVisibility("showArchived");
  const Icon = checked ? Check : Archive;
  return (
    <button
      type="button"
      className="button quiet"
      aria-pressed={checked}
      title="同时影响事项详情、默认搜索和回顾"
      onClick={toggle}
    >
      <Icon aria-hidden="true" />
      显示封存
    </button>
  );
}

export function RecordVisibility() {
  const { checked, toggle } = useVisibility("showRecords");
  return (
    <div className="setting-row">
      <div>
        <strong>记录显示</strong>
        <small>控制未封存记录和随想提醒。封存记录可在事项树顶部切换。</small>
      </div>
      <div className="record-visibility">
        <label>
          <input
            type="checkbox"
            role="switch"
            checked={checked}
            onChange={toggle}
          />
          显示记录
        </label>
      </div>
    </div>
  );
}
