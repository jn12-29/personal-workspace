import { defineConfig } from "vite";
import { fileURLToPath } from "node:url";
export default defineConfig({
  root: fileURLToPath(new URL("./web/", import.meta.url)),
  appType: "mpa",
  define: { "import.meta.env.VITE_WORKSPACE": "true" },
  build: {
    outDir: "../dist",
    emptyOutDir: true,
    license: { fileName: "third-party-licenses.md" },
  },
  plugins: [
    {
      name: "scope-app-css",
      enforce: "pre",
      transform(source, id) {
        const app = id.match(/\/(planner|knowledge)\/web\/styles\.css$/)?.[1];
        if (!app) return;
        const css = source
          .replace(/^@import [^;]+;/, "")
          .replace(/@media \((m(?:ax|in)-width:)/g, "@container pane ($1")
          .replaceAll("100dvh", "100cqh");
        return "@scope (.ws-" + app + ") {" + css + "}";
      },
    },
  ],
});
