import { Copy, Ellipsis, Globe, Trash2 } from "lucide-react";
import { useId, useRef, useState } from "react";
import type { Apply, Detail } from "./client.ts";
import { Modal, useConfirm } from "./components.tsx";

// Private HTTP origins cannot use the secure Clipboard API.
async function copyMarkdown(text: string) {
  if (navigator.clipboard) {
    await navigator.clipboard.writeText(text);
    return true;
  }
  const field = document.createElement("textarea");
  field.value = text;
  field.readOnly = true;
  field.style.cssText = "position:fixed;inset:0;opacity:0;pointer-events:none";
  document.body.append(field);
  try {
    field.select();
    return document.execCommand("copy");
  } finally {
    field.remove();
  }
}

export function NoteActions({
  detail,
  apply,
  publish,
  report,
}: {
  detail: Detail;
  apply: Apply;
  publish: () => void;
  report: (message: string, error?: boolean) => void;
}) {
  const id = useId();
  const menu = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const confirm = useConfirm();
  const [selected, select] = useState("");
  const { note } = detail;
  function close() {
    menu.current?.hidePopover();
    trigger.current?.focus({ preventScroll: true });
  }
  async function copy() {
    close();
    const text = "# " + note.title + (note.body ? "\n\n" + note.body : "");
    const copied = await copyMarkdown(text).catch(() => false);
    if (!trigger.current) return;
    if (copied) report("已复制笔记", false);
    else select(text);
  }
  async function trash() {
    close();
    if (
      await confirm(
        "移入回收站",
        "将「" + note.title + "」移入回收站？可从回收站恢复。",
      )
    )
      await apply([{ kind: "trash", id: note.id }], detail).catch((e) =>
        report(e.message),
      );
  }
  return (
    <>
      <button
        ref={trigger}
        className="icon"
        aria-label="更多笔记操作"
        title="更多操作"
        popoverTarget={id}
      >
        <Ellipsis />
      </button>
      <div
        ref={menu}
        id={id}
        popover="auto"
        className="note-actions"
        onToggle={(event) => {
          if (event.newState === "open")
            event.currentTarget
              .querySelector("button")
              ?.focus({ preventScroll: true });
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            close();
          }
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            const buttons = Array.from(
              event.currentTarget.querySelectorAll("button"),
            );
            const index = buttons.indexOf(
              document.activeElement as HTMLButtonElement,
            );
            buttons
              .at(
                (index + (event.key === "ArrowDown" ? 1 : -1)) % buttons.length,
              )
              ?.focus();
          }
        }}
        onBlur={(event) => {
          if (
            event.relatedTarget &&
            event.relatedTarget !== trigger.current &&
            !event.currentTarget.contains(event.relatedTarget)
          )
            event.currentTarget.hidePopover();
        }}
      >
        <button onClick={copy}>
          <Copy />
          复制笔记
        </button>
        <button
          onClick={() => {
            close();
            publish();
          }}
        >
          <Globe />
          发布
        </button>
        <hr />
        <button className="trash-note" onClick={trash}>
          <Trash2 />
          删除
        </button>
      </div>
      {selected && (
        <Modal title="复制笔记" close={() => select("")}>
          <p>浏览器未允许自动复制，已选中全文，可手动复制。</p>
          <textarea
            data-dialog-focus
            readOnly
            rows={8}
            aria-label="笔记全文"
            value={selected}
            onFocus={(event) => event.target.select()}
          />
        </Modal>
      )}
    </>
  );
}
