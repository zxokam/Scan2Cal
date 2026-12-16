import path from "node:path";
import baseConfig from "../tailwind.config";
import type { Config } from "tailwindcss";

const config: Config = {
  ...baseConfig,
  content: [
    path.resolve(__dirname, "index.html"),
    path.resolve(__dirname, "src/**/*.{ts,tsx}"),
    path.resolve(__dirname, "../src/components/**/*.{ts,tsx}"),
  ],
};

export default config;
