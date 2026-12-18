import { installGlobalRuntimeCompat } from "@/app/core/utils/runtime-compat.polyfill";
import { installGlobalUrlSearchParams } from "@/app/core/utils/url-search-params.polyfill";
import { createSSRApp } from "vue";
import App from "./App.vue";
import { bootstrapPwa } from "@/app/core/services/pwa.service";
import { installWritingHistoryGuard } from '@/modules/writing/utils/h5-history';
import SessionRetryBanner from '@/modules/shared/components/session-retry-banner.vue';
// #ifdef APP-PLUS
import { openNativeQrScanner } from '@/uni_modules/cams-qr-scanner';
import { registerNativeCameraScanner } from '@/app/core/services/native-scanner.service';
import {
  initFcm,
  getFcmToken,
  deleteFcmToken,
  onFcmToken,
  onFcmMessage,
  onNotificationTap,
  consumePendingNotificationTap,
  getNotificationPermissionStatus,
} from '@/uni_modules/cams-fcm';
import { registerFcmNativeApi } from '@/app/core/services/fcm.service';
// #endif

// The Android app-plus V8 engine predates URLSearchParams and ES2021+ helpers
// (like String.prototype.replaceAll). Install before any page/composable runs.
installGlobalRuntimeCompat();
installGlobalUrlSearchParams();

// #ifdef APP-PLUS
registerNativeCameraScanner(openNativeQrScanner);
registerFcmNativeApi({
  initFcm,
  getFcmToken,
  deleteFcmToken,
  onFcmToken,
  onFcmMessage,
  onNotificationTap,
  consumePendingNotificationTap,
  getNotificationPermissionStatus,
});
// #endif

bootstrapPwa();
installWritingHistoryGuard();

export function createApp() {
  const app = createSSRApp(App);
  app.component('SessionRetryBanner', SessionRetryBanner);
  return {
    app,
  };
}
