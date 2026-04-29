import {
  addCompetitionProfile,
  getCompetitionProfiles,
} from '@/app/data/api/competition-profiles.api';
import type {
  AddCompetitionProfileRequest,
  CompetitionProfile,
} from '@/app/data/models/competition-profile.model';

export async function fetchStudentCompetitionProfiles(): Promise<CompetitionProfile[]> {
  return getCompetitionProfiles();
}

export async function linkCompetitionProfile(
  payload: AddCompetitionProfileRequest,
): Promise<CompetitionProfile> {
  return addCompetitionProfile(payload);
}