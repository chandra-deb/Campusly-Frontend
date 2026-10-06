import fs from "node:fs";
import path from "node:path";
import { defineConfig, type Plugin } from "vite";
import uni from "@dcloudio/vite-plugin-uni";

/**
 * uni-app overrides Vite's `publicDir`, so files in `public/` are never copied
 * to the build output. This plugin copies them to the output root after each
 * production build — needed for files that must be served from the site root,
 * e.g. the WeChat domain verification TXT file.
 */
function copyPublicRootFiles(): Plugin {
  let outDir = "";
  let publicDir = "";

  return {
    name: "copy-public-root-files",
    apply: "build",
    configResolved(config) {
      publicDir = path.resolve(config.root, "public");
      outDir = path.resolve(config.root, config.build.outDir);
    },
    closeBundle() {
      if (!fs.existsSync(publicDir)) return;
      fs.mkdirSync(outDir, { recursive: true });
      for (const file of fs.readdirSync(publicDir)) {
        const source = path.join(publicDir, file);
        if (!fs.statSync(source).isFile()) continue;
        fs.copyFileSync(source, path.join(outDir, file));
      }
      console.log(`copied public/ root files -> ${outDir}`);
    },
  };
}

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [uni(), copyPublicRootFiles()],
  server: {
    watch: {
      ignored: ["**/node_modules/**", "**/dist/**", "**/camps_app/**", "**/.git/**"],
    },
  },
  css: {
    preprocessorOptions: {
      scss: {
        quietDeps: true,
        silenceDeprecations: ["legacy-js-api", "import"],
      },
    },
  },
});
