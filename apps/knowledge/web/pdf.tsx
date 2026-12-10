import React, { useEffect, useRef, useState } from "react";
import {
  getDocument,
  GlobalWorkerOptions,
  type PDFDocumentProxy,
  type RenderTask,
} from "pdfjs-dist";
import worker from "pdfjs-dist/build/pdf.worker.min.mjs?url";
GlobalWorkerOptions.workerSrc = worker;
export default function PdfReader() {
  const id = location.pathname.split("/").at(-1)!;
  const [doc, setDoc] = useState<PDFDocumentProxy>(),
    [page, setPage] = useState(1),
    [text, setText] = useState(""),
    [error, setError] = useState(""),
    [ready, setReady] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let active = true;
    const task = getDocument({
      url: "/a/" + id,
      cMapUrl: "/pdfjs/cmaps/",
      standardFontDataUrl: "/pdfjs/standard_fonts/",
      wasmUrl: "/pdfjs/wasm/",
      iccUrl: "/pdfjs/iccs/",
    });
    task.promise
      .then((d) => {
        if (active) setDoc(d);
      })
      .catch(() => {
        if (active) setError("无法打开此 PDF 文件");
      });
    return () => {
      active = false;
      void task.destroy();
    };
  }, [id]);
  useEffect(() => {
    if (!doc || !canvas.current) return;
    let active = true,
      render: RenderTask | undefined;
    const target = canvas.current;
    setReady(false);
    setText("");
    (async () => {
      const pdfPage = await doc.getPage(page);
      if (!active) return;
      const width = target.parentElement!.clientWidth;
      const scale =
        (Math.min(2, devicePixelRatio) * width) /
        pdfPage.getViewport({ scale: 1 }).width;
      const viewport = pdfPage.getViewport({ scale });
      target.width = Math.ceil(viewport.width);
      target.height = Math.ceil(viewport.height);
      render = pdfPage.render({ canvas: target, viewport });
      await render.promise;
      if (active) setReady(true);
      const content = await pdfPage.getTextContent();
      if (active)
        setText(
          content.items.flatMap((i) => ("str" in i ? [i.str] : [])).join(" "),
        );
    })().catch(() => {
      if (active) setError("此页渲染失败");
    });
    return () => {
      active = false;
      render?.cancel();
    };
  }, [doc, page]);
  return (
    <main className="reader pdf-reader">
      <header>
        <a href="/">知识库</a>
        <a href={"/a/" + id + "?download=1"} download>
          下载原文件
        </a>
      </header>
      <h1>PDF 阅读</h1>
      {error && <p role="alert">{error}</p>}
      <div className="actions">
        <button disabled={page === 1} onClick={() => setPage(page - 1)}>
          上一页
        </button>
        <span role="status">
          {doc ? "第 " + page + " / " + doc.numPages + " 页" : "正在打开"}
        </span>
        <button
          disabled={!doc || page >= doc.numPages}
          onClick={() => setPage(page + 1)}
        >
          下一页
        </button>
      </div>
      <div>
        <canvas
          ref={canvas}
          aria-label={ready ? "已渲染第 " + page + " 页" : "正在渲染页面"}
        />
      </div>
      {text && (
        <details>
          <summary>本页文本</summary>
          <p>{text}</p>
        </details>
      )}
    </main>
  );
}
