import React, { useEffect, useId, useState, useMemo } from "react";
import Markdown from "react-markdown";
import gfm from "remark-gfm";
import math from "remark-math";
import katex from "rehype-katex";
import "katex/dist/katex.min.css";
function Diagram({ source }: { source: string }) {
  const id = "diagram" + useId().replace(/[^a-z0-9]/gi, "");
  const [svg, setSvg] = useState(""),
    [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    (async () => {
      const { default: mermaid } = await import("mermaid");
      mermaid.initialize({
        startOnLoad: false,
        securityLevel: "strict",
        suppressErrorRendering: true,
        flowchart: { htmlLabels: false },
        secure: [
          "securityLevel",
          "startOnLoad",
          "maxTextSize",
          "suppressErrorRendering",
          "secure",
          "dompurifyConfig",
        ],
      });
      const { svg } = await mermaid.render(id, source);
      if (active) {
        setSvg("data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg));
        setError("");
      }
    })().catch(() => {
      if (active) {
        setError("图表语法有误");
        setSvg("");
      }
    });
    return () => {
      active = false;
    };
  }, [id, source]);
  return svg ? (
    <img alt="Mermaid 图表" src={svg} />
  ) : (
    <code>
      {error && error + "\n"}
      {source}
    </code>
  );
}
export function MarkdownView({ body }: { body: string }) {
  const components = useMemo<import("react-markdown").Components>(
    () => ({
      code: ({ className, children }) =>
        className === "language-mermaid" ? (
          <Diagram source={String(children).trimEnd()} />
        ) : (
          <code className={className}>{children}</code>
        ),
      img: ({ src, alt }) =>
        typeof src === "string" && /^\/a\/[\da-f-]+$/i.test(src) ? (
          <img src={src} alt={alt ?? "图片"} />
        ) : (
          <span>{alt || "外部图片"}</span>
        ),
      a: ({ href, children }) => (
        <a href={href} rel="noreferrer">
          {children}
        </a>
      ),
    }),
    [],
  );
  return (
    <div className="markdown">
      <Markdown
        remarkPlugins={[gfm, math]}
        rehypePlugins={[katex]}
        skipHtml
        components={components}
      >
        {body}
      </Markdown>
    </div>
  );
}
