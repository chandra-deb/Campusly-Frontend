<script setup lang="ts">
import { onLaunch, onShow, onHide } from "@dcloudio/uni-app";
import { bootstrapAuthCore } from '@/app/core/bootstrap/auth.bootstrap';

onLaunch(() => {
  bootstrapAuthCore();
  console.log("App Launch");
});
onShow(() => {
  console.log("App Show");
});
onHide(() => {
  console.log("App Hide");
});
</script>
<style></style>

