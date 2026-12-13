import React, { useMemo, useState, useEffect } from "react";
import CodeMirror from "@uiw/react-codemirror";
import { markdown } from "@codemirror/lang-markdown";
import { EditorView } from "@codemirror/view";
import type { Action } from "../shared/model.ts";
import { type Apply, type Detail, upload } from "./client.ts";
const extensions = [markdown(), EditorView.lineWrapping];
export function Editor({
  d,
  apply,
  done,
  report,
}: {
  d: Detail;
  apply: Apply;
  done: () => void;
  report: (text: string) => void;
}) {
  const [dark, setDark] = useState(
    () => getComputedStyle(document.documentElement).colorScheme === "dark",
  );
  useEffect(() => {
    const sync = () =>
      setDark(
        getComputedStyle(document.documentElement).colorScheme === "dark",
      );
    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, {
      attributeFilter: ["data-theme"],
    });
    const system = matchMedia("(prefers-color-scheme: dark)");
    system.addEventListener("change", sync);
    return () => {
      observer.disconnect();
      system.removeEventListener("change", sync);
    };
  }, []);
  const key = "knowledge-draft:" + d.epoch + ":" + d.note.id;
  const original = useMemo(() => {
    const stored = sessionStorage.getItem(key);
    return stored
      ? (JSON.parse(stored) as {
          title: string;
          body: string;
          revision: number;
          version: number;
          assets: string[];
        })
      : {
          title: d.note.title,
          body: d.note.body,
          revision: d.revision,
          version: d.note.version,
          assets: [] as string[],
        };
  }, [key]);
  const [draft, setDraft] = useState(original),
    [busy, setBusy] = useState(false),
    [view, setView] = useState<EditorView>();
  const update = (fields: Partial<typeof draft>) =>
    setDraft((current) => {
      const next = { ...current, ...fields };
      sessionStorage.setItem(key, JSON.stringify(next));
      return next;
    });
  async function attach(file: File) {
    setBusy(true);
    try {
      const id = await upload(file),
        text =
          (file.type.startsWith("image/") ? "!" : "") +
          "[" +
          file.name.replace(/[\[\]]/g, "") +
          "](/a/" +
          id +
          ")";
      const selection = view?.state.selection.main;
      if (view && selection)
        view.dispatch({
          changes: { from: selection.from, to: selection.to, insert: text },
          selection: { anchor: selection.from + text.length },
        });
      setDraft((current) => {
        const next = {
          ...current,
          body: view?.state.doc.toString() ?? current.body + text,
          assets: [...current.assets, id],
        };
        sessionStorage.setItem(key, JSON.stringify(next));
        return next;
      });
    } catch (e) {
      report((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function save() {
    if (busy) return;
    setBusy(true);
    try {
      if (d.note.version !== draft.version)
        throw Error("笔记已在别处修改。复制草稿后取消编辑，重新读取当前内容。");
      const actions: Action[] = draft.assets.map((asset) => ({
        kind: "attachment.add",
        id: d.note.id,
        asset,
      }));
      if (d.note.title !== draft.title)
        actions.push({ kind: "title", id: d.note.id, value: draft.title });
      if (d.note.body !== draft.body)
        actions.push({ kind: "body", id: d.note.id, value: draft.body });
      if (actions.length) await apply(actions, d);
      sessionStorage.removeItem(key);
      done();
    } catch (e) {
      report((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section
      className="editor"
      onKeyDown={(e) => {
        if ((e.metaKey || e.ctrlKey) && e.key === "s") {
          e.preventDefault();
          void save();
        }
      }}
      onPaste={(e) => {
        const image = Array.from(e.clipboardData.files).find((f) =>
          f.type.startsWith("image/"),
        );
        if (image) {
          e.preventDefault();
          void attach(image);
        }
      }}
    >
      <label>
        标题
        <input
          autoFocus
          value={draft.title}
          onChange={(e) => update({ title: e.target.value })}
        />
      </label>
      <div aria-label="Markdown 编辑器">
        <CodeMirror
          theme={dark ? "dark" : "light"}
          value={draft.body}
          extensions={extensions}
          onCreateEditor={setView}
          basicSetup={{
            lineNumbers: false,
            foldGutter: false,
            highlightActiveLine: false,
          }}
          minHeight="260px"
          onChange={(body) => update({ body })}
        />
      </div>
      <div className="actions">
        <button
          className="primary"
          disabled={busy || !draft.title.trim()}
          onClick={save}
        >
          保存笔记
        </button>
        <label className="button">
          添加附件
          <input
            className="sr"
            type="file"
            onChange={(e) => {
              if (e.target.files?.[0]) void attach(e.target.files[0]);
              e.target.value = "";
            }}
          />
        </label>
        <button
          onClick={() => {
            if (
              (draft.title !== d.note.title || draft.body !== d.note.body) &&
              !confirm("放弃未保存的修改？")
            )
              return;
            sessionStorage.removeItem(key);
            done();
          }}
        >
          取消编辑
        </button>
      </div>
    </section>
  );
}
