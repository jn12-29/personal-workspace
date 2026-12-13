import React, { useEffect, useState } from "react";
import { request } from "./client.ts";
export function Settings({ report }: { report: (s: string) => void }) {
  const [file, setFile] = useState("AGENTS.md"),
    [body, setBody] = useState(""),
    [version, setVersion] = useState("");
  useEffect(() => {
    let active = true;
    setVersion("");
    request<{ body: string; version: string } | string>(
      file === "overview.md" ? "/overview.md" : "/documents/" + file,
    )
      .then((d) => {
        if (active) {
          setBody(typeof d === "string" ? d : d.body);
          setVersion(typeof d === "string" ? "" : d.version);
        }
      })
      .catch((e) => report(e.message));
    return () => {
      active = false;
    };
  }, [file, report]);
  return (
    <section>
      <h3>Personal Agent</h3>
      <p>
        <a
          href={
            (document.documentElement.dataset.knowledge ?? "") +
            "/install/cli.tgz"
          }
        >
          下载同版本 CLI
        </a>
        ，安装后连接当前地址。
      </p>
      <pre>
        npm install -g ./knowledge-cli.tgz{"\n"}knowledge config --server{" "}
        {document.documentElement.dataset.knowledge ?? location.origin}
        {"\n"}knowledge doctor
      </pre>
      <label>
        工作区文件
        <select value={file} onChange={(e) => setFile(e.target.value)}>
          {["AGENTS.md", "MEMORY.md", "overview.md"].map((f) => (
            <option key={f}>{f}</option>
          ))}
        </select>
      </label>
      <textarea
        aria-label="工作区文件内容"
        rows={12}
        value={body}
        readOnly={!version}
        onChange={(e) => setBody(e.target.value)}
      />
      {version && (
        <button
          onClick={() =>
            request<{ version: string }>("/documents/" + file, {
              body,
              version,
            })
              .then((r) => {
                setVersion(r.version);
                report("已保存文件");
              })
              .catch((e) => report(e.message))
          }
        >
          保存文件
        </button>
      )}
    </section>
  );
}
