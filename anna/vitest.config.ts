import path from "node:path";
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

const rootDir = path.resolve(__dirname, "..");
const annaDir = __dirname;

export default defineConfig({
  plugins: [react()],
  resolve: {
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
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts", "tests/**/*.test.tsx"],
  },
});
