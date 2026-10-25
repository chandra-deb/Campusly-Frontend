import { defineConfig } from "vite";
import uni from "@dcloudio/vite-plugin-uni";
import { VitePWA } from "vite-plugin-pwa";

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [
    uni(),
    VitePWA({
      registerType: "prompt",
      injectRegister: null,
      workbox: {
        globPatterns: [
          "**/*.{js,css,html,json,ico,png,jpg,jpeg,svg,webp,gif,woff,woff2,ttf,eot}",
        ],
        navigateFallback: "/index.html",
        navigateFallbackDenylist: [/^\/api\//],
        cleanupOutdatedCaches: true,
        clientsClaim: true,
      },
      manifest: {
        name: "Campusly",
        short_name: "Campusly",
        description: "Campusly - an activity management app",
        start_url: "/",
        display: "standalone",
        background_color: "#ffffff",
        theme_color: "#ffffff",
        icons: [
          { src: "/static/icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "/static/icon-512.png", sizes: "512x512", type: "image/png" },
        ],
        shortcuts: [
          {
            name: "Scan QR Code",
            short_name: "Scan QR",
            description: "Open the Campusly QR scanner",
            url: "/#/modules/student/pages/qr-scanner",
            icons: [{ src: "/static/icon-192.png", sizes: "192x192", type: "image/png" }],
          },
        ],
      },
    }),
  ],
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
