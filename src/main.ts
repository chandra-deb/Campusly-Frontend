import { createSSRApp } from "vue";
import App from "./App.vue";
import { bootstrapPwa } from "@/app/core/services/pwa.service";
import { installWritingHistoryGuard } from '@/modules/writing/utils/h5-history';
import SessionRetryBanner from '@/modules/shared/components/session-retry-banner.vue';

bootstrapPwa();
installWritingHistoryGuard();

export function createApp() {
  const app = createSSRApp(App);
  app.component('SessionRetryBanner', SessionRetryBanner);
  return {
    app,
  };
}
