type QueryValue = string | number | boolean | null | undefined | Array<string | number | boolean>;

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function decodeQueryComponent(value: string): string {
  return safeDecode(value.replace(/\+/g, ' '));
}

export function normalizeQueryValue(value: unknown): string {
  if (typeof value === 'string') {
    return value;
  }

  if (Array.isArray(value)) {
    const first = value[0];
    if (typeof first === 'string' || typeof first === 'number' || typeof first === 'boolean') {
      return String(first);
    }
    return '';
  }

  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }

  return '';
}

export function normalizeQueryRecord(query: Record<string, unknown>): Record<string, string> {
  const normalized: Record<string, string> = {};

  Object.entries(query).forEach(([key, value]) => {
    const normalizedValue = normalizeQueryValue(value);
    if (normalizedValue) {
      normalized[key] = normalizedValue;
    }
  });

  return normalized;
}

export function parseQueryString(rawQuery: string): Record<string, string> {
  const query = rawQuery.startsWith('?') ? rawQuery.slice(1) : rawQuery;
  const parsed: Record<string, string> = {};

  if (!query) {
    return parsed;
  }

  query.split('&').forEach((segment) => {
    if (!segment) {
      return;
    }

    const [rawKey, ...rawValueParts] = segment.split('=');
    const key = decodeQueryComponent(rawKey ?? '').trim();

    if (!key) {
      return;
    }

    parsed[key] = decodeQueryComponent(rawValueParts.join('='));
  });

  return parsed;
}

export function expandSceneQuery(query: Record<string, unknown>): Record<string, string> {
  const normalized = normalizeQueryRecord(query);
  const scene = normalized.scene;

  if (!scene) {
    return normalized;
  }

  const { scene: _scene, ...rest } = normalized;
  return {
    ...parseQueryString(safeDecode(scene)),
    ...rest,
  };
}

export function buildQueryString(query: Record<string, QueryValue>): string {
  const segments = Object.entries(query).flatMap(([key, value]) => {
    const normalizedValue = normalizeQueryValue(value);
    if (!normalizedValue) {
      return [];
    }

    return `${encodeURIComponent(key)}=${encodeURIComponent(normalizedValue)}`;
  });

  return segments.join('&');
}

export function appendQueryToPath(path: string, query: Record<string, QueryValue>): string {
  const queryString = buildQueryString(query);
  if (!queryString) {
    return path;
  }

  return `${path}${path.includes('?') ? '&' : '?'}${queryString}`;
}
