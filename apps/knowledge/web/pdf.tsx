import { useEffect, useRef, useState } from "react";
import { getDocument, GlobalWorkerOptions, AnnotationMode } from "pdfjs-dist";
import worker from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import "pdfjs-dist/web/pdf_viewer.css";
GlobalWorkerOptions.workerSrc = worker;

export default function PdfReader() {
  const id = location.pathname.split("/").at(-1)!;
  const region = useRef<HTMLDivElement>(null);
  const [status, show] = useState("正在打开…"),
    [error, fail] = useState(false),
    [attempt, retry] = useState(0);
  useEffect(() => {
    const container = region.current!;
    const controller = new AbortController();
    const task = getDocument({
      url: "/a/" + id,
      cMapUrl: "/pdfjs/cmaps/",
      standardFontDataUrl: "/pdfjs/standard_fonts/",
      wasmUrl: "/pdfjs/wasm/",
      iccUrl: "/pdfjs/iccs/",
    });
    let dispose: (() => void) | undefined;
    fail(false);
    Promise.all([task.promise, import("pdfjs-dist/web/pdf_viewer.mjs")])
      .then(([doc, { PDFViewer, EventBus }]) => {
        if (controller.signal.aborted) return;
        const eventBus = new EventBus();
        const options = {
          container,
          eventBus,
          annotationMode: AnnotationMode.DISABLE,
          enableAutoLinking: false,
          abortSignal: controller.signal,
        };
        const viewer = new PDFViewer(options);
        const fit = () => {
          viewer.currentScaleValue = "page-width";
        };
        const resize = new ResizeObserver(fit);
        eventBus.on("pagesinit", () => {
          fit();
          resize.observe(container);
          show("1 / " + doc.numPages);
        });
        eventBus.on("pagechanging", ({ pageNumber }: { pageNumber: number }) =>
          show(pageNumber + " / " + doc.numPages),
        );
        eventBus.on("pagerendered", ({ error }: { error?: Error }) => {
          if (error) fail(true);
        });
        viewer.setDocument(doc);
        dispose = () => {
          resize.disconnect();
          viewer.setDocument(null);
        };
        return viewer.pagesPromise;
      })
      .catch(() => {
        if (!controller.signal.aborted) fail(true);
      });
    return () => {
      controller.abort();
      dispose?.();
      void task.destroy();
    };
  }, [id, attempt]);
  return (
    <main className="pdf-reader">
      <header>
        <a href="/">知识库</a>
        <span role="status">{status}</span>
        <a href={"/a/" + id + "?download=1"} download>
          下载原文件
        </a>
      </header>
      {error && (
        <p role="alert">
          PDF 加载失败 <button onClick={() => retry((n) => n + 1)}>重试</button>
        </p>
      )}
      <div className="pdf-frame">
        <div
          ref={region}
          className="pdf-scroll"
          tabIndex={0}
          aria-label="连续阅读 PDF"
        >
          <div className="pdfViewer" />
        </div>
      </div>
    </main>
  );
}
