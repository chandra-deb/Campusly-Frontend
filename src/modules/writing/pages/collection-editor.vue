<script setup lang="ts">
import { ref } from 'vue';
import { onLoad, onShow, onHide, onUnload, onBackPress } from '@dcloudio/uni-app';
import { useCollectionEditor } from '../composables/use-collection-editor';
import { useWritingLeaveGuard } from '../composables/use-post-editor';
import CollectionMembershipEditor from '../components/collection-membership-editor.vue';
const editor = useCollectionEditor();
const { collection, form, members, candidates, busy, ready, dirty, error, notice, membersMore, candidatesMore } = editor;
const guard = useWritingLeaveGuard(dirty, busy);
let id: number | undefined;
const validRoute = ref(true);
onLoad(query => { const param = query?.collection_id ?? query?.id; id = param !== undefined ? Number(param) : undefined; if ((query?.collection_id !== undefined && query?.id !== undefined && query.collection_id !== query.id) || (id !== undefined && (!Number.isSafeInteger(id) || id <= 0))) { validRoute.value = false; error.value = 'Invalid collection link.'; return; } void editor.load(id); });
onShow(guard.activate); onHide(guard.deactivate); onUnload(() => { guard.dispose(); editor.dispose(); });
onBackPress(event => event.from === 'navigateBack' ? false : guard.back());
</script>
<template>
    <view class="page">
        <text class="heading">{{ collection ? 'Edit collection' : 'Create collection' }}</text>
        <text v-if="busy" role="status">Request in progress…</text><text v-if="error" role="alert">{{ error }}</text><text v-if="notice" role="status">{{ notice }}</text>
        <button v-if="validRoute && !ready && !busy" @click="editor.load(id)">Retry loading</button>
        <template v-if="ready">
            <text>{{ dirty ? 'Unsaved collection details' : 'No unsaved collection details' }}</text>
            <label for="collection-name">Collection name (1–80 characters)</label><input id="collection-name" v-model="form.name" :disabled="busy" :maxlength="-1" aria-label="Collection name" />
            <label for="collection-description">Description (optional, up to 500 characters)</label><textarea id="collection-description" v-model="form.description" :disabled="busy" :maxlength="-1" aria-label="Collection description" />
            <button :disabled="busy" @click="editor.save()">Save collection details</button>
            <CollectionMembershipEditor v-if="collection" :members="members" :candidates="candidates" :busy="busy" :members-more="membersMore" :candidates-more="candidatesMore" @membership="editor.membership" @more="editor.more" />
            <text v-else>Save the collection before adding posts.</text>
        </template>
    </view>
</template>
<style scoped>.page { max-width: 760px; margin: auto; padding: 20px; } text, label { display: block; margin: 10px 0; line-height: 1.6; } .heading { font-size: 24px; font-weight: 700; } input, textarea { width: 100%; box-sizing: border-box; padding: 12px; background: #f1f5f9; border: 1px solid #cad5e2; border-radius: 8px; } textarea { height: 140px; } button { margin: 12px 0; }</style>
