import { computed, ref } from 'vue';
import type { ChatUser, ChatViewerRole } from '../models/chat.types';
import { DEMO_USERS, VIEWER_BY_ROLE } from './mock/seed';
import { CHAT_ROLE_META, CHAT_ROLE_STORAGE_KEY } from './chat.config';

function readStoredRole(): ChatViewerRole {
    if (typeof uni !== 'undefined') {
        try {
            const stored = uni.getStorageSync(CHAT_ROLE_STORAGE_KEY);
            if (
                stored === 'student' ||
                stored === 'leader' ||
                stored === 'president' ||
                stored === 'member_drafter' ||
                stored === 'member_ops' ||
                stored === 'group_assistant'
            ) {
                return stored;
            }
        } catch {
            // Fall through to the default role.
        }
    }
    return 'student';
}

const role = ref<ChatViewerRole>(readStoredRole());

export function setSessionRole(next: ChatViewerRole): void {
    role.value = next;
}

export function useChatSession() {
    const viewer = computed<ChatUser>(
        () => DEMO_USERS[VIEWER_BY_ROLE[role.value]] ?? DEMO_USERS['u-ayesha'],
    );
    const meta = computed(
        () => CHAT_ROLE_META.find((item) => item.role === role.value) ?? CHAT_ROLE_META[0],
    );
    return {
        role,
        viewer,
        meta,
        roles: CHAT_ROLE_META,
        setRole: setSessionRole,
    };
}
