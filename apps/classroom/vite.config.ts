import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    host: "0.0.0.0",
    allowedHosts: true,
    port: Number(process.env.PORT ?? 5190),
    strictPort: true,
    proxy: {
      "/api": {
        target: `http://localhost:${process.env.CLASSROOM_API_PORT ?? 8787}`,
      },
    },
  },
  build: {
    chunkSizeWarningLimit: 4500,
    rollupOptions: {
      output: {
        manualChunks(id) {
          // Vite's lazy-load helper and Rollup's CommonJS helpers are shared by every
          // chunk. Left to chance they land inside a heavy vendor chunk (monaco), and
          // the entry then has to download that chunk just to lazy-load anything.
          if (id.includes("vite/preload-helper") || id.includes("commonjsHelpers")) return "vendor-react";
          if (id.includes("node_modules/monaco-editor")) return "vendor-monaco";
          if (id.includes("node_modules/three")) return "vendor-three";
          if (id.includes("node_modules/katex")) return "vendor-katex";
          if (
            id.includes("node_modules/mermaid") ||
            id.includes("node_modules/cytoscape") ||
            id.includes("node_modules/dagre") ||
            id.includes("node_modules/d3-")
          ) return "vendor-mermaid";
          if (id.includes("node_modules/@excalidraw")) return "vendor-excalidraw";
          if (id.includes("node_modules/react")) return "vendor-react";
        },
      },
    },
  },
});
