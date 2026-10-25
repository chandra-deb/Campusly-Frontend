import { createSSRApp } from "vue";
import App from "./App.vue";
import { bootstrapPwa } from "@/app/core/services/pwa.service";

bootstrapPwa();

export function createApp() {
  const app = createSSRApp(App);
  return {
    app,
  };
}
