import fs from "node:fs";
import path from "node:path";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

const rootDir = path.resolve(__dirname, "..");
const annaDir = __dirname;

/**
 * Rewrites the single root-absolute PDF.js worker path inside the shared
 * `../src/components/scanner/imageProcessing.ts` so the Anna bundle resolves
 * it relatively (`./pdfjs/pdf.worker.min.mjs`) under per-app origins without
 * touching the standalone Next.js source file.
 */
function annaRelativeAssetsPlugin(): Plugin {
  return {
    name: "anna-relative-assets",
    transform(code, id) {
      if (id.replace(/\\/g, "/").endsWith("/src/components/scanner/imageProcessing.ts")) {
        return {
          code: code.replace('"/pdfjs/pdf.worker.min.mjs"', '"./pdfjs/pdf.worker.min.mjs"'),
          map: null,
        };
      }
      return null;
    },
    closeBundle() {
      // Copy minimal static assets from the parent repo into bundle/ so the Anna
      // bundle is completely self-contained without duplicating them in git.
      const copies: [string, string][] = [
        [path.join(rootDir, "public", "assets", "logos", "logo-mark.svg"), path.join(annaDir, "bundle", "assets", "logos", "logo-mark.svg")],
        [path.join(rootDir, "public", "assets", "logos", "favicon.svg"), path.join(annaDir, "bundle", "assets", "logos", "favicon.svg")],
        [path.join(rootDir, "public", "assets", "icons", "scan.svg"), path.join(annaDir, "bundle", "assets", "icons", "scan.svg")],
        [path.join(rootDir, "public", "pdfjs", "pdf.worker.min.mjs"), path.join(annaDir, "bundle", "pdfjs", "pdf.worker.min.mjs")],
      ];
      for (const [src, dest] of copies) {
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        fs.copyFileSync(src, dest);
      }
    },
  };
}

export default defineConfig({
  base: "./",
  plugins: [react(), annaRelativeAssetsPlugin()],
  css: {
    postcss: annaDir,
  },
  resolve: {
    dedupe: ["react", "react-dom"],
    alias: [
      { find: /^@\/hooks\/providers$/, replacement: path.resolve(annaDir, "src/hooks/providers.tsx") },
      { find: /^@\/hooks\/useScanWorkflow$/, replacement: path.resolve(annaDir, "src/hooks/useScanWorkflow.ts") },
      { find: /^@\/components\/ui\/ScanGlyph$/, replacement: path.resolve(annaDir, "src/components/ScanGlyph.tsx") },
      { find: /^@\/components\/ui\/Controls$/, replacement: path.resolve(annaDir, "src/components/Controls.tsx") },
      { find: /^@\/components\/navigation\/AppShell$/, replacement: path.resolve(annaDir, "src/components/AppShell.tsx") },
      { find: "@anna", replacement: path.resolve(annaDir, "src") },
      { find: "@", replacement: path.resolve(rootDir, "src") },
    ],
  },
  server: {
    fs: {
      allow: [rootDir],
    },
  },
  build: {
    outDir: "bundle",
    emptyOutDir: true,
    sourcemap: false,
    rollupOptions: {
      external: ["/static/anna-apps/_sdk/latest/index.js"],
    },
  },
});
