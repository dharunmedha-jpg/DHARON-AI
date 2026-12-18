
import fs from "node:fs";
import path from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const projectRoot = path.resolve(__dirname, "..");
const legacyAssetsDir = path.resolve(projectRoot, "frontend", "assets");

const MIME_TYPES = {
  ".glb": "model/gltf-binary",
  ".gltf": "model/gltf+json",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".json": "application/json",
};

function serveProtectedRobotAssets() {
  const middleware = (req, res, next) => {
    const reqUrl = (req.url || "").split("?")[0];

    if (!reqUrl.startsWith("/assets/")) {
      return next();
    }

    const relativePath = reqUrl.slice("/assets/".length);
    const resolvedPath = path.resolve(legacyAssetsDir, relativePath);

    if (
      !resolvedPath.startsWith(legacyAssetsDir) ||
      !fs.existsSync(resolvedPath)
    ) {
      return next();
    }

    const stat = fs.statSync(resolvedPath);
    if (!stat.isFile()) return next();

    const ext = path.extname(resolvedPath).toLowerCase();

    res.setHeader(
      "Content-Type",
      MIME_TYPES[ext] || "application/octet-stream"
    );

    res.setHeader("Content-Length", stat.size);
    fs.createReadStream(resolvedPath).pipe(res);
  };

  return {
    name: "serve-protected-robot-assets",

    configureServer(server) {
      server.middlewares.use(middleware);
    },

    configurePreviewServer(server) {
      server.middlewares.use(middleware);
    },
  };
}

export default defineConfig({
  // Vercel deploys at the root URL
  base: "/",

  plugins: [react(), serveProtectedRobotAssets()],

  // Resolve Three.js imports from frontend-react/node_modules
  resolve: {
    alias: [
      {
        find: /^three\/addons\/(.*)$/,
        replacement:
          path.resolve(__dirname, "node_modules/three/examples/jsm") + "/$1",
      },
      {
        find: /^three$/,
        replacement: path.resolve(
          __dirname,
          "node_modules/three/build/three.module.js"
        ),
      },
    ],
  },

  server: {
    port: 5173,

    fs: {
      allow: [projectRoot],
    },

    proxy: {
      "/api": "http://127.0.0.1:5000",
      "/generated_images": "http://127.0.0.1:5000",
      "/generated_audio": "http://127.0.0.1:5000",
      "/uploads": "http://127.0.0.1:5000",
    },
  },

  build: {
    outDir: "dist",
    assetsDir: "static",
    emptyOutDir: true,
  },
});
