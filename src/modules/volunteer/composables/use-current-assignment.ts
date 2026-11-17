import { ref, type Ref } from 'vue';
import { getMyCurrentVolunteerAssignment } from '@/app/data/api/volunteer.api';
import type { CurrentVolunteerAssignmentResponse } from '@/app/data/models/volunteer-current-assignment.models';

export interface CurrentAssignmentState {
  data: Ref<CurrentVolunteerAssignmentResponse>;
  syncedAtMs: Ref<number>;
  loading: Ref<boolean>;
  load: () => Promise<CurrentVolunteerAssignmentResponse>;
}

const emptySnapshot = (): CurrentVolunteerAssignmentResponse => ({
  serverTime: null,
  assignment: null,
});

/**
 * Silent background loader for the single current assignment. There are no
 * lifecycle hooks here: callers call load() from onShow/onLoad. Any failure is
 * an empty snapshot — no toast, and never stale data from another assignment.
 */
export function useCurrentAssignment(): CurrentAssignmentState {
  const data = ref<CurrentVolunteerAssignmentResponse>(emptySnapshot());
  const syncedAtMs = ref(0);
  const loading = ref(false);
  let seq = 0;

  async function load(): Promise<CurrentVolunteerAssignmentResponse> {
    const current = ++seq;
    loading.value = true;
    try {
      const response = await getMyCurrentVolunteerAssignment();
      if (current === seq) {
        data.value = response;
        syncedAtMs.value = Date.now();
      }
    } catch {
      if (current === seq) {
        data.value = emptySnapshot();
        syncedAtMs.value = 0;
      }
    } finally {
      if (current === seq) loading.value = false;
    }
    return data.value;
  }

  return { data, syncedAtMs, loading, load };
}
