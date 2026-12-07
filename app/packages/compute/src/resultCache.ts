export type ResultCache<T> = {
  readonly get: (key: string) => T | undefined;
  readonly set: (key: string, value: T) => void;
  readonly has: (key: string) => boolean;
  readonly delete: (key: string) => boolean;
  readonly clear: () => void;
  readonly size: () => number;
  readonly keys: () => readonly string[];
};

/**
 * Ephemeral in-memory LRU cache keyed by deterministic inputHash.
 * Holds derived compute results only — never written to undo history or autosave.
 */
export function createResultCache<T = unknown>(maxEntries = 32): ResultCache<T> {
  const cap = Math.max(1, Math.floor(maxEntries));
  const entries = new Map<string, T>();

  return {
    get: (key: string): T | undefined => {
      if (!entries.has(key)) return undefined;
      const value = entries.get(key) as T;
      entries.delete(key);
      entries.set(key, value);
      return value;
    },
    set: (key: string, value: T): void => {
      if (entries.has(key)) {
        entries.delete(key);
      } else if (entries.size >= cap) {
        const oldestKey = entries.keys().next().value;
        if (oldestKey !== undefined) {
          entries.delete(oldestKey);
        }
      }
      entries.set(key, value);
    },
    has: (key: string): boolean => entries.has(key),
    delete: (key: string): boolean => entries.delete(key),
    clear: (): void => {
      entries.clear();
    },
    size: (): number => entries.size,
    keys: (): readonly string[] => [...entries.keys()],
  };
}
