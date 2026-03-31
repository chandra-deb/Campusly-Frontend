import type { AuthMeResponse } from '@/app/data/models/auth.models';
import { APP_ROUTES, normalizeRoutePath, toPageUrl } from '@/app/routes/app-routes';

export type ChromeNavRole = 'student' | 'president' | 'admin' | 'volunteer';
export type ChromeIconName = 'home' | 'compass' | 'stack' | 'spark' | 'briefcase' | 'plus' | 'users' | 'shield';

export type ChromeNavItem = {
  key: string
  label: string
  route: string
  matchRoutes: string[]
  icon: ChromeIconName
};

type ChromeNavOptions = {
  presidentOrgId?: number | null
  baseHomeRoute?: string
};

function withQuery(path: string, query?: Record<string, string | number | null | undefined>): string {
  const entries = Object.entries(query ?? {}).filter(([, value]) => value !== undefined && value !== null && value !== '');
  if (!entries.length) {
    return toPageUrl(path);
  }

  const search = entries.map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`).join('&');
  return `${toPageUrl(path)}?${search}`;
}

export function resolveChromeRole(roleLabel?: string, explicitRole?: ChromeNavRole): ChromeNavRole {
  if (explicitRole) {
    return explicitRole;
  }

  switch ((roleLabel ?? '').trim().toUpperCase()) {
    case 'PRESIDENT':
      return 'president';
    case 'ADMIN':
      return 'admin';
    case 'VOLUNTEER':
      return 'volunteer';
    default:
      return 'student';
  }
}

export function getPresidentOrgId(user: AuthMeResponse | null | undefined): number | null {
  return user?.organization_roles.find((role) => role.role === 'PRESIDENT' && role.is_active)?.org_id ?? null;
}

export function resolveVolunteerBaseHome(user: AuthMeResponse | null | undefined): string {
  const presidentOrgId = getPresidentOrgId(user);
  return presidentOrgId ? APP_ROUTES.PRESIDENT_HOME : APP_ROUTES.STUDENT_HOME;
}

export function buildChromeNavItems(role: ChromeNavRole, options: ChromeNavOptions = {}): ChromeNavItem[] {
  const presidentOrgId = options.presidentOrgId ?? null;
  const volunteerBaseHome = options.baseHomeRoute ?? APP_ROUTES.STUDENT_HOME;

  if (role === 'admin') {
    return [
      {
        key: 'home',
        label: 'Home',
        route: toPageUrl(APP_ROUTES.ADMIN_HOME),
        matchRoutes: [APP_ROUTES.ADMIN_HOME],
        icon: 'shield',
      },
      {
        key: 'organizations',
        label: 'Orgs',
        route: toPageUrl(APP_ROUTES.ADMIN_ORGANIZATIONS),
        matchRoutes: [APP_ROUTES.ADMIN_ORGANIZATIONS, APP_ROUTES.ADMIN_ORGANIZATION_DETAIL],
        icon: 'users',
      },
    ];
  }

  if (role === 'president') {
    return [
      {
        key: 'home',
        label: 'Home',
        route: toPageUrl(APP_ROUTES.PRESIDENT_HOME),
        matchRoutes: [APP_ROUTES.PRESIDENT_HOME],
        icon: 'briefcase',
      },
      {
        key: 'activities',
        label: 'Activities',
        route: withQuery(APP_ROUTES.PRESIDENT_ACTIVITY_LIST, { orgId: presidentOrgId }),
        matchRoutes: [
          APP_ROUTES.PRESIDENT_ACTIVITY_LIST,
          APP_ROUTES.PRESIDENT_REGISTRATIONS,
          APP_ROUTES.PRESIDENT_INVITE,
          APP_ROUTES.PRESIDENT_WINDOWS,
          APP_ROUTES.PRESIDENT_SESSION_ANALYTICS,
          APP_ROUTES.PRESIDENT_WINDOW_DETAIL,
          APP_ROUTES.PRESIDENT_STAMP_REVIEW,
        ],
        icon: 'stack',
      },
      {
        key: 'builder',
        label: 'Builder',
        route: withQuery(APP_ROUTES.PRESIDENT_ACTIVITY_BUILDER, { orgId: presidentOrgId }),
        matchRoutes: [APP_ROUTES.PRESIDENT_ACTIVITY_BUILDER],
        icon: 'plus',
      },
      {
        key: 'volunteer',
        label: 'Volunteer',
        route: toPageUrl(APP_ROUTES.VOLUNTEER_HOME),
        matchRoutes: [APP_ROUTES.PRESIDENT_VOLUNTEERS, APP_ROUTES.VOLUNTEER_HOME, APP_ROUTES.VOLUNTEER_SHIFT, APP_ROUTES.VOLUNTEER_SUMMARY],
        icon: 'spark',
      },
    ];
  }

  if (role === 'volunteer') {
    return [
      {
        key: 'workspace',
        label: 'Home',
        route: toPageUrl(volunteerBaseHome),
        matchRoutes: [volunteerBaseHome],
        icon: 'home',
      },
      {
        key: 'activities',
        label: 'Activities',
        route: toPageUrl(APP_ROUTES.STUDENT_ACTIVITY_LIST),
        matchRoutes: [APP_ROUTES.STUDENT_ACTIVITY_LIST, APP_ROUTES.STUDENT_ACTIVITY_DETAIL, APP_ROUTES.STUDENT_ACTIVITY_PARTICIPANTS],
        icon: 'compass',
      },
      {
        key: 'progress',
        label: 'My Hub',
        route: toPageUrl(APP_ROUTES.STUDENT_PROGRESS_LIST),
        matchRoutes: [
          APP_ROUTES.STUDENT_PROGRESS_LIST,
          APP_ROUTES.STUDENT_PROGRESS_DETAIL,
          APP_ROUTES.STUDENT_ATTENDANCE_ENTRY,
          APP_ROUTES.STUDENT_ATTENDANCE_CONFIRMATION,
        ],
        icon: 'stack',
      },
      {
        key: 'volunteer',
        label: 'Volunteer',
        route: toPageUrl(APP_ROUTES.VOLUNTEER_HOME),
        matchRoutes: [APP_ROUTES.VOLUNTEER_HOME, APP_ROUTES.VOLUNTEER_SHIFT, APP_ROUTES.VOLUNTEER_SUMMARY],
        icon: 'spark',
      },
    ];
  }

  return [
    {
      key: 'home',
      label: 'Home',
      route: toPageUrl(APP_ROUTES.STUDENT_HOME),
      matchRoutes: [APP_ROUTES.STUDENT_HOME],
      icon: 'home',
    },
    {
      key: 'activities',
      label: 'Activities',
      route: toPageUrl(APP_ROUTES.STUDENT_ACTIVITY_LIST),
      matchRoutes: [APP_ROUTES.STUDENT_ACTIVITY_LIST, APP_ROUTES.STUDENT_ACTIVITY_DETAIL, APP_ROUTES.STUDENT_ACTIVITY_PARTICIPANTS],
      icon: 'compass',
    },
    {
      key: 'progress',
      label: 'My Hub',
      route: toPageUrl(APP_ROUTES.STUDENT_PROGRESS_LIST),
      matchRoutes: [
        APP_ROUTES.STUDENT_PROGRESS_LIST,
        APP_ROUTES.STUDENT_PROGRESS_DETAIL,
        APP_ROUTES.STUDENT_ATTENDANCE_ENTRY,
        APP_ROUTES.STUDENT_ATTENDANCE_CONFIRMATION,
      ],
      icon: 'stack',
    },
    {
      key: 'volunteer',
      label: 'Volunteer',
      route: toPageUrl(APP_ROUTES.VOLUNTEER_HOME),
      matchRoutes: [APP_ROUTES.VOLUNTEER_HOME, APP_ROUTES.VOLUNTEER_SHIFT, APP_ROUTES.VOLUNTEER_SUMMARY],
      icon: 'spark',
    },
  ];
}

export function getCurrentChromeRoute(): string {
  const pages = getCurrentPages() as Array<{ route?: string }>;
  return normalizeRoutePath(pages[pages.length - 1]?.route ?? '');
}

export function isChromeTopLevelRoute(routePath: string, items: ChromeNavItem[]): boolean {
  const normalizedRoute = normalizeRoutePath(routePath);
  return items.some((item) => normalizeRoutePath(item.route) === normalizedRoute);
}

export function resolveChromeBackRoute(
  routePath: string,
  items: ChromeNavItem[],
  explicitFallback?: string,
): string {
  if (explicitFallback) {
    return toPageUrl(explicitFallback);
  }

  const normalizedRoute = normalizeRoutePath(routePath);
  const matchingItem = items.find((item) => item.matchRoutes.includes(normalizedRoute));

  if (matchingItem) {
    return matchingItem.route;
  }

  return items[0]?.route ?? toPageUrl(APP_ROUTES.STUDENT_HOME);
}
