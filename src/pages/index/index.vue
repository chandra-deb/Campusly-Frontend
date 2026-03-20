
<script setup lang="ts">
import { ref } from 'vue'

const title = ref('标题')
const list = ref([
  {
    name: '选项一',
    subname: '选项一描述',
    color: '#ffaa7f',
    fontSize: '20'
  },
  {
    name: '选项二禁用',
    disabled: true
  },
  {
    name: '开启load加载',
    loading: true
  }
])
const show = ref(false)
</script>

<template>
  <view style="padding: 20px">
    <up-button type="primary">Hello uView</up-button>
  </view>

  <view>
    <up-action-sheet :actions="list" :title="title" :show="show"></up-action-sheet>
    <up-button @click="show = true">打开ActionSheet</up-button>
  </view>
</template>
