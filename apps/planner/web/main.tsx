import { createRoot } from "react-dom/client";
import { App } from "./app.tsx";
import "./styles.css";
import "../../../packages/ui/theme.css";

createRoot(document.getElementById("root")!).render(<App />);
