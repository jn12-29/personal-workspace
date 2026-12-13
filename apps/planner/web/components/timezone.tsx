import { useId, useState } from "react";
import { validTimezone } from "../../shared/dates.ts";
const names = Intl.supportedValuesOf("timeZone");
export function Timezone({
  timezone,
  save,
}: {
  timezone: string;
  save: (zone: string) => Promise<boolean>;
}) {
  const id = useId(),
    device = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const [draft, set] = useState<string>(),
    [checked, check] = useState(false);
  const [busy, wait] = useState(false),
    [error, fail] = useState(false);
  async function commit(value: string) {
    wait(true);
    try {
      if (await save(value)) reset();
      else fail(true);
    } finally {
      wait(false);
    }
  }
  const zone = (draft ?? timezone).trim(),
    dirty = zone !== timezone;
  const invalid = checked && dirty && !validTimezone(zone);
  function reset() {
    fail(false);
    set(undefined);
    check(false);
  }
  return (
    <form
      className="setting-row"
      onSubmit={(e) => {
        e.preventDefault();
        if (!validTimezone(zone)) {
          check(true);
          return;
        }
        if (dirty && !busy) void commit(zone);
      }}
    >
      <label htmlFor={id}>工作区时区</label>
      <fieldset
        disabled={busy}
        className="button-group"
        style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}
      >
        <input
          id={id}
          list={id + "-zones"}
          value={draft ?? timezone}
          aria-invalid={invalid}
          onBlur={() => check(true)}
          onChange={(e) => {
            set(e.target.value);
            check(false);
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape" && !e.nativeEvent.isComposing) {
              e.preventDefault();
              reset();
            }
          }}
        />
        <datalist id={id + "-zones"}>
          {names.map((z) => (
            <option value={z} key={z} />
          ))}
        </datalist>
        {dirty ? (
          <>
            <button type="submit" className="button primary">
              更新时区
            </button>
            <button type="button" className="button" onClick={reset}>
              取消
            </button>
          </>
        ) : (
          device !== timezone && (
            <button
              type="button"
              className="button"
              onClick={() => {
                void commit(device);
              }}
            >
              使用本机时区（{device}）
            </button>
          )
        )}
      </fieldset>
      {error && (
        <small className="field-error" role="alert">
          时区未保存，请重试。
        </small>
      )}
      {invalid && (
        <small role="alert" className="field-error">
          请从列表选择时区，例如 {device}。
        </small>
      )}
    </form>
  );
}
