import React from "react";
import { createRoot } from "react-dom/client";
import { App } from "./app.tsx";
import "./styles.css";
import "../../../packages/ui/theme.css";
const PdfReader = React.lazy(() => import("./pdf.tsx"));
createRoot(document.getElementById("root")!).render(
  location.pathname.startsWith("/pdf/") ? (
    <React.Suspense fallback={<p>正在打开 PDF</p>}>
      <PdfReader />
    </React.Suspense>
  ) : (
    <App />
  ),
);
