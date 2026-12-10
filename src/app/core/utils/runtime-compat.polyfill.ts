/**
 * Minimal ES2021+ runtime compatibility layer for the Android app-plus V8
 * service engine (which predates String.prototype.replaceAll, Array/String.at,
 * and Object.hasOwn).
 *
 * Keeps pages and third-party libraries (e.g., uview-plus) from aborting renders
 * on older embedded V8 builds while remaining a zero-cost no-op on modern runtimes.
 */

export interface RuntimeCompatTargets {
  StringPrototype: Record<string, unknown>;
  ArrayPrototype: Record<string, unknown>;
  ObjectConstructor: Record<string, unknown>;
}

function compatReplaceAll(
  this: string,
  searchValue: string | RegExp,
  replaceValue: string | ((substring: string, ...args: unknown[]) => string),
): string {
  const source = String(this);
  if (searchValue instanceof RegExp) {
    if (!searchValue.global) {
      throw new TypeError('String.prototype.replaceAll called with a non-global RegExp argument');
    }
    return source.replace(searchValue, replaceValue as string);
  }

  const needle = String(searchValue);
  if (typeof replaceValue === 'function') {
    if (needle === '') {
      let out = '';
      for (let i = 0; i <= source.length; i += 1) {
        out += replaceValue('', i, source);
        if (i < source.length) out += source[i];
      }
      return out;
    }
    let out = '';
    let cursor = 0;
    while (cursor <= source.length) {
      const idx = source.indexOf(needle, cursor);
      if (idx === -1) {
        out += source.slice(cursor);
        break;
      }
      out += source.slice(cursor, idx) + replaceValue(needle, idx, source);
      cursor = idx + needle.length;
    }
    return out;
  }

  const replacement = String(replaceValue);
  if (needle === '') {
    return replacement + source.split('').join(replacement) + replacement;
  }
  return source.split(needle).join(replacement);
}

function compatAt<T>(this: ArrayLike<T>, index: number): T | undefined {
  const len = this.length >>> 0;
  const relative = Math.trunc(index) || 0;
  const k = relative >= 0 ? relative : len + relative;
  if (k < 0 || k >= len) {
    return undefined;
  }
  return this[k];
}

function compatHasOwn(target: object, key: PropertyKey): boolean {
  return Object.prototype.hasOwnProperty.call(Object(target), key);
}

export function installRuntimeCompatPolyfills(targets: RuntimeCompatTargets): void {
  if (typeof targets.StringPrototype.replaceAll !== 'function') {
    Object.defineProperty(targets.StringPrototype, 'replaceAll', {
      configurable: true,
      writable: true,
      value: compatReplaceAll,
    });
  }

  if (typeof targets.ArrayPrototype.at !== 'function') {
    Object.defineProperty(targets.ArrayPrototype, 'at', {
      configurable: true,
      writable: true,
      value: compatAt,
    });
  }

  if (typeof targets.StringPrototype.at !== 'function') {
    Object.defineProperty(targets.StringPrototype, 'at', {
      configurable: true,
      writable: true,
      value: compatAt,
    });
  }

  if (typeof targets.ObjectConstructor.hasOwn !== 'function') {
    Object.defineProperty(targets.ObjectConstructor, 'hasOwn', {
      configurable: true,
      writable: true,
      value: compatHasOwn,
    });
  }
}

/** Install on the global built-in prototypes once, before any page code runs. */
export function installGlobalRuntimeCompat(): void {
  installRuntimeCompatPolyfills({
    StringPrototype: String.prototype as unknown as Record<string, unknown>,
    ArrayPrototype: Array.prototype as unknown as Record<string, unknown>,
    ObjectConstructor: Object as unknown as Record<string, unknown>,
  });
}
