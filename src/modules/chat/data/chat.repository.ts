import { CHAT_DATA_SOURCE } from './chat.config';
import type { ChatRepository } from '../models/chat.types';
import { MockChatRepository } from './mock/chat.mock';
import { ApiChatRepository } from './api/chat.repository.api';

let repository: ChatRepository | null = null;

/**
 * The only entry point pages use for chat data. Swapping `CHAT_DATA_SOURCE`
 * swaps every screen without touching a page or component.
 */
export function getChatRepository(): ChatRepository {
    if (!repository) {
        repository =
            CHAT_DATA_SOURCE === 'mock'
                ? new MockChatRepository()
                : new ApiChatRepository();
    }
    return repository;
}

/** Test seam: forget the singleton so a fresh demo state is constructed. */
export function resetChatRepositorySingleton(): void {
    repository = null;
}
