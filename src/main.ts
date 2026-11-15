import { createSSRApp } from "vue";
import App from "./App.vue";
import { bootstrapPwa } from "@/app/core/services/pwa.service";
import { installWritingHistoryGuard } from '@/modules/writing/utils/h5-history';

bootstrapPwa();
installWritingHistoryGuard();

export function createApp() {
  const app = createSSRApp(App);
  return {
    app,
  };
}
