import { COMPETITION_PROFILE_ENDPOINTS } from '@/app/core/constants/api.constants';
import { request } from '@/app/data/api/http.client';
import type { AddCompetitionProfileRequest, CompetitionProfile } from '@/app/data/models/competition-profile.model';
import { mapCompetitionProfile, unwrapApiPayload } from '@/app/data/models/competition-profile.model';

export async function getCompetitionProfiles(): Promise<CompetitionProfile[]> {
  const response = await request<unknown>({
    url: COMPETITION_PROFILE_ENDPOINTS.LIST,
    method: 'GET',
  });

  const rawItems = unwrapApiPayload<unknown[]>(response);
  return (Array.isArray(rawItems) ? rawItems : []).map(mapCompetitionProfile);
}

export async function addCompetitionProfile(
  payload: AddCompetitionProfileRequest,
): Promise<CompetitionProfile> {
  const response = await request<unknown>({
    url: COMPETITION_PROFILE_ENDPOINTS.ADD,
    method: 'POST',
    data: payload,
  });

  const responsePayload = unwrapApiPayload<unknown>(response);
  return mapCompetitionProfile(responsePayload);
}