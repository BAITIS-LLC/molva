import path from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// STUDIO_BASE=/studio/ when Studio is served under the classroom web server (Replit, one port)
export default defineConfig({
  base: process.env.STUDIO_BASE ?? "/",
  plugins: [react()],
  // Dev: the Classroom API on :8787, the same way the Classroom app reaches it. In the one-port
  // deployment Studio is served under /studio/ by the Classroom server and /api is already there.
  server: { proxy: { "/api": { target: process.env.CLASSROOM_API ?? "http://localhost:8787", rewrite: (p) => p.replace(/^\/api/, "") } } },
  resolve: {
    // One three.js for Studio and presenter3d. Two copies make VRM's shaders fail (LES-AV-023).
    dedupe: ["three", "@pixiv/three-vrm", "remotion", "@remotion/player", "@remotion/three", "@react-three/fiber"],
    alias: {
      "@saitory/presenter3d": path.resolve(__dirname, "../../packages/presenter3d/src/index.ts"),
      three: path.resolve(__dirname, "../../node_modules/three"),
      "@pixiv/three-vrm": path.resolve(__dirname, "../../node_modules/@pixiv/three-vrm"),
      "@react-three/fiber": path.resolve(__dirname, "../../node_modules/@react-three/fiber"),
      "@remotion/three": path.resolve(__dirname, "../../node_modules/@remotion/three"),
    },
  },
  build: {
    chunkSizeWarningLimit: 1000,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes("node_modules/@mediapipe")) return "vendor-mediapipe";
          if (id.includes("node_modules/three") || id.includes("node_modules/@pixiv/three-vrm")) return "vendor-three";
          if (id.includes("node_modules/react")) return "vendor-react";
        },
      },
    },
  },
});
