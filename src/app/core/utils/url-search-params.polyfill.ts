/**
 * Minimal URLSearchParams compatibility layer for WebViews that predate the
 * API (notably the Android app-plus WebView, where `URLSearchParams is not
 * defined` breaks every page that builds a query string).
 *
 * Covers the members this app uses: set/get/size/toString, construction from a
 * query string or record, and URL.prototype.searchParams. Encoding follows
 * the URLSearchParams rules: spaces become '+', everything else is percent
 * encoded by encodeURIComponent.
 */

type InitValue = string | number | boolean | null | undefined;
type Init = string | Record<string, InitValue> | CompatURLSearchParams;

export interface PolyfillScope {
  URLSearchParams?: unknown;
  URL?: { prototype: Record<string, unknown> };
}

function decodeComponent(raw: string): string {
  try {
    return decodeURIComponent(raw.replace(/\+/g, ' '));
  } catch {
    // Malformed percent escape: keep the raw value rather than throwing.
    return raw;
  }
}

function encodeComponent(value: string): string {
  return encodeURIComponent(value).replace(/%20/g, '+');
}

export class CompatURLSearchParams {
  private entries: Array<[string, string]> = [];

  constructor(init?: Init) {
    if (!init) return;

    if (typeof init === 'string') {
      const query = init.startsWith('?') ? init.slice(1) : init;
      if (!query) return;
      for (const pair of query.split('&')) {
        if (!pair) continue;
        const separator = pair.indexOf('=');
        const key = separator === -1 ? pair : pair.slice(0, separator);
        const value = separator === -1 ? '' : pair.slice(separator + 1);
        this.entries.push([decodeComponent(key), decodeComponent(value)]);
      }
      return;
    }

    if (init instanceof CompatURLSearchParams) {
      this.entries = init.entries.map(([key, value]) => [key, value]);
      return;
    }

    for (const [key, value] of Object.entries(init)) {
      if (value !== undefined && value !== null) {
        this.set(key, String(value));
      }
    }
  }

  set(key: string, value: string): void {
    const index = this.entries.findIndex(([entryKey]) => entryKey === key);
    if (index === -1) {
      this.entries.push([key, value]);
    } else {
      this.entries[index] = [key, value];
    }
  }

  get(key: string): string | null {
    const entry = this.entries.find(([entryKey]) => entryKey === key);
    return entry ? entry[1] : null;
  }

  get size(): number {
    return this.entries.length;
  }

  keys(): string[] {
    return this.entries.map(([key]) => key);
  }

  toString(): string {
    return this.entries
      .map(([key, value]) => `${encodeComponent(key)}=${encodeComponent(value)}`)
      .join('&');
  }
}

function urlSupportsSearchParams(urlConstructor: NonNullable<PolyfillScope['URL']>): boolean {
  try {
    const probe = new (urlConstructor as unknown as new (url: string) => {
      searchParams?: { get?: unknown };
    })('https://example.test/?a=1');
    return !!probe.searchParams && typeof probe.searchParams.get === 'function';
  } catch {
    return false;
  }
}

export function installUrlSearchParamsPolyfill(scope: PolyfillScope): void {
  if (typeof scope.URLSearchParams === 'undefined') {
    scope.URLSearchParams = CompatURLSearchParams;
  }

  const urlConstructor = scope.URL;
  if (!urlConstructor || urlSupportsSearchParams(urlConstructor)) {
    return;
  }

  Object.defineProperty(urlConstructor.prototype, 'searchParams', {
    configurable: true,
    get(this: { search?: string }) {
      return new CompatURLSearchParams(this.search ?? '');
    },
  });
}

/** Install on the runtime global. Call once, before any page code runs. */
export function installGlobalUrlSearchParams(): void {
  const scope: PolyfillScope | null =
    typeof globalThis !== 'undefined'
      ? (globalThis as unknown as PolyfillScope)
      : typeof window !== 'undefined'
        ? (window as unknown as PolyfillScope)
        : null;

  if (scope) {
    installUrlSearchParamsPolyfill(scope);
  }
}
