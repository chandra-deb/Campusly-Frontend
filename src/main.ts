import { VueQueryPlugin, QueryClient } from '@tanstack/vue-query';
import { createSSRApp } from "vue";
import App from "./App.vue";

const queryClient = new QueryClient();

export function createApp() {
  const app = createSSRApp(App);
  app.use(VueQueryPlugin, {
    queryClient,
  });
  return {
    app,
  };
}
