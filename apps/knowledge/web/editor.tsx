import { useConfirm } from "./components.tsx";
import React, {
  useMemo,
  useState,
  useEffect,
  useRef,
  useCallback,
} from "react";
import CodeMirror from "@uiw/react-codemirror";
import { markdown } from "@codemirror/lang-markdown";
import { EditorView } from "@codemirror/view";
import type { Action } from "../shared/model.ts";
import { type Apply, type Detail, upload } from "./client.ts";
const extensions = [markdown(), EditorView.lineWrapping];
const basicSetup = {
  lineNumbers: false,
  foldGutter: false,
  highlightActiveLine: false,
};
export const draftKey = (d: Detail) =>
  "knowledge-draft:" + d.epoch + ":" + d.note.id;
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
  const confirm = useConfirm();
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
  const key = draftKey(d);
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
    [operation, setOperation] = useState<"" | "save" | "attach">(""),
    [view, setView] = useState<EditorView>();
  const busy = !!operation;
  const latest = useRef(original);
  const timer = useRef<number | undefined>(undefined);
  const flush = useCallback(() => {
    if (timer.current === undefined) return;
    clearTimeout(timer.current);
    timer.current = undefined;
    try {
      sessionStorage.setItem(key, JSON.stringify(latest.current));
    } catch {
      report("浏览器无法暂存草稿，请在离开前保存笔记。");
    }
  }, [key, report]);
  useEffect(() => {
    const hide = () => {
      if (document.hidden) flush();
    };
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", hide);
    return () => {
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", hide);
      flush();
    };
  }, [flush]);
  const update = useCallback(
    (fields: Partial<typeof draft>) => {
      latest.current = { ...latest.current, ...fields };
      setDraft(latest.current);
      timer.current ??= window.setTimeout(flush, 250);
    },
    [flush],
  );
  const changeBody = useCallback((body: string) => update({ body }), [update]);
  function discard() {
    clearTimeout(timer.current);
    timer.current = undefined;
    sessionStorage.removeItem(key);
    done();
  }
  async function attach(file: File) {
    if (busy) return;
    setOperation("attach");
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
      update({
        body: view?.state.doc.toString() ?? latest.current.body + text,
        assets: [...latest.current.assets, id],
      });
    } catch (e) {
      report((e as Error).message);
    } finally {
      setOperation("");
    }
  }
  async function save() {
    if (busy || !draft.title.trim()) return;
    flush();
    setOperation("save");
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
      discard();
    } catch (e) {
      report((e as Error).message);
    } finally {
      setOperation("");
    }
  }
  return (
    <section
      className="editor"
      onKeyDown={(e) => {
        if (
          !e.nativeEvent.isComposing &&
          e.keyCode !== 229 &&
          (e.metaKey || e.ctrlKey) &&
          e.key.toLowerCase() === "s"
        ) {
          e.preventDefault();
          if (!e.nativeEvent.isComposing) void save();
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
          readOnly={busy}
          value={draft.title}
          onChange={(e) => update({ title: e.target.value })}
        />
      </label>
      <div aria-label="Markdown 编辑器">
        <CodeMirror
          theme={dark ? "dark" : "light"}
          autoFocus
          value={draft.body}
          extensions={extensions}
          onCreateEditor={setView}
          basicSetup={basicSetup}
          editable={!busy}
          readOnly={busy}
          minHeight="260px"
          onChange={changeBody}
        />
      </div>
      <div className="actions">
        <button
          className="primary"
          disabled={busy || !draft.title.trim()}
          onClick={save}
        >
          {operation === "save" ? "正在保存…" : "保存笔记"}
        </button>
        <label className="button">
          {operation === "attach" ? "上传中…" : "添加附件"}
          <input
            className="sr"
            disabled={busy}
            type="file"
            onChange={(e) => {
              if (e.target.files?.[0]) void attach(e.target.files[0]);
              e.target.value = "";
            }}
          />
        </label>
        <button
          disabled={busy}
          onClick={async () => {
            if (
              (draft.title !== d.note.title ||
                draft.body !== d.note.body ||
                draft.assets.length > 0) &&
              !(await confirm("放弃修改", "未保存的笔记内容和附件选择将丢失。"))
            )
              return;
            discard();
          }}
        >
          取消编辑
        </button>
      </div>
    </section>
  );
}
