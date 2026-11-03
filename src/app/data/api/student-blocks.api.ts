import { BLOCK_ENDPOINTS } from '@/app/core/constants/api.constants';
import { request } from '@/app/data/api/http.client';
import { unwrapApiPayload } from '@/app/data/models/activity.models';
import {
    mapActiveBlocksResponse,
    mapBlockCandidatesResponse,
    mapCreateBlocksResponse,
    mapUnblockResponse,
} from '@/app/data/models/student-blocks.models';
import type {
    ActiveBlocksResponse,
    BlockCandidatesResponse,
    CreateBlocksPayload,
    CreateBlocksResponse,
    UnblockResponse,
} from '@/app/data/models/student-blocks.models';

async function call(url: string, method: 'GET' | 'POST', data?: unknown): Promise<unknown> {
    const response = await request<unknown>({ url, method, data: data as UniApp.RequestOptions['data'] });
    return unwrapApiPayload<unknown>(response);
}

export async function getBlockCandidates(orgId: number, sourceActivityIds: number[]): Promise<BlockCandidatesResponse> {
    return mapBlockCandidatesResponse(await call(BLOCK_ENDPOINTS.CANDIDATES(orgId, sourceActivityIds), 'GET'));
}

export async function createBlocks(orgId: number, payload: CreateBlocksPayload): Promise<CreateBlocksResponse> {
    return mapCreateBlocksResponse(await call(BLOCK_ENDPOINTS.CREATE(orgId), 'POST', payload));
}

export async function getActiveBlocks(orgId: number): Promise<ActiveBlocksResponse> {
    return mapActiveBlocksResponse(await call(BLOCK_ENDPOINTS.LIST(orgId), 'GET'));
}

/** Lift every active block in a batch, or only the given students of that batch. */
export async function unblockBatch(orgId: number, batchId: number, studentIds?: number[]): Promise<UnblockResponse> {
    const body = studentIds && studentIds.length ? { student_ids: studentIds } : {};
    return mapUnblockResponse(await call(BLOCK_ENDPOINTS.UNBLOCK_BATCH(orgId, batchId), 'POST', body));
}

/** Lift the active blocks of the given students across batches. */
export async function unblockStudents(orgId: number, studentIds: number[]): Promise<UnblockResponse> {
    return mapUnblockResponse(await call(BLOCK_ENDPOINTS.UNBLOCK_STUDENTS(orgId), 'POST', { student_ids: studentIds }));
}
