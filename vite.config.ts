import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import { viteSingleFile } from "vite-plugin-singlefile";
import path from "path";

// `--mode singlefile` packs the whole app into one HTML file, for sharing a clickable copy.
export default defineConfig(({ mode }) => ({
  server: { host: "::", port: 8080, proxy: mode === "server" ? { "/api": "http://localhost:3000" } : undefined },
  plugins: [react(), ...(mode === "singlefile" ? [viteSingleFile()] : [])],
  build: { outDir: mode === "singlefile" ? "dist-single" : "dist" },
  resolve: { alias: { "@": path.resolve(__dirname, "./src") } },
}));
