import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

export default defineConfig({
  base: "./",
  resolve: { alias: { "@": fileURLToPath(new URL("../web", import.meta.url)) }, dedupe: ["react", "react-dom"] },
  esbuild: { jsx: "automatic" },
});
