import { ThemeSelector, type Theme } from "../../../packages/ui/theme.tsx";
import { useEffect, useRef, useState } from "react";
import { ChevronRight, Copy, Download } from "lucide-react";
import { request } from "./client.ts";
import { Modal, useConfirm } from "./components.tsx";
import pkg from "../package.json" with { type: "json" };

const documents = [
  ["AGENTS.md", "Agent 操作指南"],
  ["MEMORY.md", "用户偏好与长期约定"],
  ["overview.md", "知识库概览 · 只读"],
] as const;

function DocumentEditor({ file, close }: { file: string; close: () => void }) {
  const confirm = useConfirm();
  const [body, setBody] = useState("");
  const [original, setOriginal] = useState("");
  const [version, setVersion] = useState("");
  const [status, setStatus] = useState("正在读取…");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    request<{ body: string; version: string } | string>(
      file === "overview.md" ? "/overview.md" : "/documents/" + file,
      undefined,
      controller.signal,
    )
      .then((data) => {
        const text = typeof data === "string" ? data : data.body;
        setBody(text);
        setOriginal(text);
        setVersion(typeof data === "string" ? "" : data.version);
        setStatus("");
      })
      .catch((e) => {
        if (!controller.signal.aborted) setStatus(e.message);
      });
    return () => controller.abort();
  }, [file]);
  async function save() {
    setBusy(true);
    try {
      const next = await request<{ version: string }>("/documents/" + file, {
        body,
        version,
      });
      setVersion(next.version);
      setOriginal(body);
      setStatus("已保存文件");
    } catch (e) {
      setStatus((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      title={file}
      close={async () => {
        if (
          !busy &&
          (body === original ||
            (await confirm("放弃修改", "「" + file + "」的未保存修改将丢失。")))
        )
          close();
      }}
    >
      <textarea
        className="document-source"
        aria-label="工作区文件内容"
        rows={14}
        value={body}
        readOnly={!version || busy}
        onChange={(e) => {
          setBody(e.target.value);
          setStatus("");
        }}
      />
      <div className="actions">
        <span role="status">{status}</span>
        {version && (
          <button
            className="primary"
            disabled={busy || original === body}
            onClick={save}
          >
            {busy ? "正在保存…" : "保存文件"}
          </button>
        )}
      </div>
    </Modal>
  );
}

export function Settings({
  workspaceSettings,
}: {
  workspaceSettings?: () => void;
}) {
  const [theme, setTheme] = useState<Theme>(
    () => (document.documentElement.dataset.theme as Theme) || "system",
  );
  function applyTheme(next: Theme) {
    setTheme(next);
    if (next === "system") {
      localStorage.removeItem("knowledge-theme");
      delete document.documentElement.dataset.theme;
    } else {
      localStorage.setItem("knowledge-theme", next);
      document.documentElement.dataset.theme = next;
    }
  }
  const [file, select] = useState("");
  const [message, report] = useState("");
  const field = useRef<HTMLTextAreaElement>(null);
  const origin = document.documentElement.dataset.knowledge ?? location.origin;
  const command = "knowledge config --server " + origin;
  async function copy() {
    try {
      await navigator.clipboard.writeText(command);
      report("已复制连接命令");
    } catch {
      field.current?.select();
      report("已选中连接命令，可手动复制");
    }
  }
  return (
    <div className="knowledge-settings">
      <h1>知识库设置</h1>
      <section>
        <h2>Personal Agent</h2>
        <div className="setting-row">
          <div>
            <strong>Knowledge CLI</strong>
            <small>
              下载后运行 <code>npm install -g ./knowledge-cli.tgz</code>
            </small>
          </div>
          <a
            className="button"
            href={origin + "/install/cli.tgz"}
            target="_blank"
            rel="noreferrer"
          >
            <Download />
            下载同版本 CLI
          </a>
        </div>
        <div className="setting-row command-row">
          <label htmlFor="knowledge-command">连接当前知识库</label>
          <div>
            <textarea
              rows={1}
              spellCheck={false}
              ref={field}
              id="knowledge-command"
              aria-label="CLI 连接命令"
              value={command}
              readOnly
            />
            <button onClick={copy}>
              <Copy />
              复制命令
            </button>
          </div>
          <small role="status">
            {message || "连接后运行 knowledge doctor 检查服务和版本。"}
          </small>
        </div>
      </section>
      <section>
        <h2>外观</h2>
        <div className="setting-row">
          <strong>主题</strong>
          {workspaceSettings ? (
            <button onClick={workspaceSettings}>
              在工作区设置中调整
              <ChevronRight />
            </button>
          ) : (
            <ThemeSelector value={theme} change={applyTheme} />
          )}
        </div>
      </section>
      <section>
        <h2>工作区文件</h2>
        {documents.map(([name, description]) => (
          <button
            key={name}
            className="setting-row document-link"
            onClick={() => select(name)}
          >
            <span>
              <strong>{name}</strong>
              <small>{description}</small>
            </span>
            <ChevronRight />
          </button>
        ))}
      </section>
      <section>
        <h2>键盘快捷键</h2>
        {["搜索知识库", "新建笔记", "保存笔记", "撤销操作"].map((label, i) => (
          <div className="setting-row" key={label}>
            {label}
            <kbd>
              {["⌘ / Ctrl + K", "N", "⌘ / Ctrl + S", "⌘ / Ctrl + Z"][i]}
            </kbd>
          </div>
        ))}
      </section>
      <section>
        <h2>服务信息</h2>
        <div className="setting-row">
          <div>
            <strong>Personal Knowledge · v{pkg.version}</strong>
            <small>{origin}</small>
          </div>
        </div>
      </section>
      {file && <DocumentEditor file={file} close={() => select("")} />}
    </div>
  );
}
