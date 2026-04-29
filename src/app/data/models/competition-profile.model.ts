export type CompetitionPlatform =
  | 'HACKERRANK'
  | 'LEETCODE'
  | 'CODEFORCES'
  | 'CODECHEF'
  | 'CUSTOM';

export interface CompetitionProfile {
  platform: CompetitionPlatform;
  handle: string;
  added_at: string;
}

export interface AddCompetitionProfileRequest {
  platform: CompetitionPlatform;
  handle: string;
}

export interface ApiErrorResponse {
  message: string;
}

export const COMPETITION_PLATFORMS: { label: string; value: CompetitionPlatform }[] = [
  { label: 'HackerRank', value: 'HACKERRANK' },
  { label: 'LeetCode', value: 'LEETCODE' },
  { label: 'Codeforces', value: 'CODEFORCES' },
  { label: 'CodeChef', value: 'CODECHEF' },
  { label: 'Custom', value: 'CUSTOM' },
];

export function mapCompetitionProfile(raw: unknown): CompetitionProfile {
  const obj = raw as Record<string, unknown>;
  return {
    platform: String(obj.platform ?? '') as CompetitionPlatform,
    handle: String(obj.handle ?? ''),
    added_at: String(obj.added_at ?? ''),
  };
}

export function unwrapApiPayload<T>(response: unknown): T {
  const obj = response as { data?: T };
  if (obj && typeof obj === 'object' && 'data' in obj) {
    return obj.data as T;
  }
  return response as T;
}