import { cp } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { resolve, dirname, join } from "node:path";
import { defineConfig } from "vite";
const pdf = dirname(
  fileURLToPath(import.meta.resolve("pdfjs-dist/package.json")),
);
export default defineConfig(({ mode }) => {
  const root = fileURLToPath(
    new URL(mode === "reader" ? "./reader/" : "./web/", import.meta.url),
  );
  const outDir = resolve(
    root,
    mode === "reader" ? "../reader-dist" : "../dist",
  );
  return {
    root,
    publicDir: resolve(root, "../public"),
    build: {
      outDir,
      emptyOutDir: true,
      license: { fileName: "third-party-licenses.md" },
    },
    plugins: [
      {
        name: "pdf-resources",
        async writeBundle() {
          await Promise.all(
            ["cmaps", "standard_fonts", "wasm", "iccs", "LICENSE"].map((name) =>
              cp(join(pdf, name), join(outDir, "pdfjs", name), {
                recursive: true,
              }),
            ),
          );
        },
      },
    ],
  };
});
