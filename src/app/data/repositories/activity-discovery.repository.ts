import { getActivities } from '../api/activities.api';
import { loadDiscoveryActivities } from './activity-discovery-loader';

export const getDiscoveryActivities = () => loadDiscoveryActivities(params => getActivities(params, true));
