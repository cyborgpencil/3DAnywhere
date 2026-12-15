import { scrubDiagnosticsText } from './diagnosticsLog';

export const CRASH_LOG_MAX_ENTRIES = 50;
export const CRASH_LOG_DB_NAME = '3da-crash-log';
const CRASH_LOG_STORE = 'entries';
const CRASH_LOG_DB_VERSION = 1;
const MAX_STACK_CHARS = 1200;
const MAX_MESSAGE_CHARS = 400;

export type CrashErrorSource = 'boundary' | 'window-error' | 'unhandledrejection';

export type CrashLogEntry = {
  readonly id?: number | undefined;
  readonly ts: string;
  readonly source: CrashErrorSource;
  readonly boundary: string;
  readonly message: string;
  readonly stack?: string | undefined;
};

export type CrashLogInput = {
  readonly source: CrashErrorSource;
  readonly boundary?: string | undefined;
  readonly message: string;
  readonly stack?: string | undefined;
  readonly ts?: string | undefined;
};

export type CrashReportMeta = {
  readonly appVersion?: string | undefined;
  readonly mode?: string | undefined;
};

export type CrashLogStoreOptions = {
  readonly dbName?: string | undefined;
  readonly maxEntries?: number | undefined;
  readonly indexedDB?: IDBFactory | null | undefined;
};

export type CrashLogStore = {
  readonly record: (input: CrashLogInput) => Promise<CrashLogEntry>;
  readonly list: () => Promise<readonly CrashLogEntry[]>;
  readonly count: () => Promise<number>;
  readonly clear: () => Promise<void>;
  readonly formatReport: (meta?: CrashReportMeta) => Promise<string>;
};

function scrubSingleLine(line: string): string {
  return scrubDiagnosticsText(line)
    .replace(/\\\\[^\s\\]+\\[^\s"'<>]+/g, '<path>')
    .replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, '<ip>')
    .replace(/https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?[^\s"'<>)]*/gi, '<local-url>')
    .replace(/([?&](?:token|key|auth|secret|email|user|session)=)[^&\s"'<>)]+/gi, '$1<redacted>')
    .trim();
}

/** Strips local paths, file URIs, emails, IPv4 addresses, local URLs, and sensitive query tokens. */
export function scrubCrashText(raw: string, maxChars = MAX_MESSAGE_CHARS): string {
  if (!raw) return '';
  const cleaned = raw
    .split(/\r?\n/)
    .map((line) => scrubSingleLine(line))
    .filter((line) => line.length > 0)
    .join('\n')
    .trim();
  if (cleaned.length <= maxChars) {
    return cleaned;
  }
  return `${cleaned.slice(0, Math.max(0, maxChars - 3))}...`;
}

function normalizeEntry(input: CrashLogInput): CrashLogEntry {
  const boundary = scrubCrashText(input.boundary ?? 'app', 64).replace(/\n/g, ' ') || 'app';
  const message =
    scrubCrashText(input.message, MAX_MESSAGE_CHARS).replace(/\n/g, ' ') || 'Unexpected error';
  const stack = input.stack ? scrubCrashText(input.stack, MAX_STACK_CHARS) : undefined;
  return {
    ts: input.ts ?? new Date().toISOString(),
    source: input.source,
    boundary,
    message,
    ...(stack ? { stack } : {}),
  };
}

function openCrashDb(factory: IDBFactory, dbName: string): Promise<IDBDatabase> {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = factory.open(dbName, CRASH_LOG_DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(CRASH_LOG_STORE)) {
        db.createObjectStore(CRASH_LOG_STORE, { keyPath: 'id', autoIncrement: true });
      }
    };
    request.onsuccess = () => {
      resolve(request.result);
    };
    request.onerror = () => {
      reject(request.error ?? new Error('Unable to open crash log IndexedDB'));
    };
  });
}

function reqPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => {
      resolve(request.result);
    };
    request.onerror = () => {
      reject(request.error ?? new Error('IndexedDB request failed'));
    };
  });
}

function txPromise(tx: IDBTransaction): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => {
      resolve();
    };
    tx.onerror = () => {
      reject(tx.error ?? new Error('IndexedDB transaction failed'));
    };
    tx.onabort = () => {
      reject(tx.error ?? new Error('IndexedDB transaction aborted'));
    };
  });
}

function trimMemory(entries: CrashLogEntry[], maxEntries: number): CrashLogEntry[] {
  return entries.length > maxEntries ? entries.slice(entries.length - maxEntries) : entries;
}

function resolveIdbFactory(explicit: IDBFactory | null | undefined): IDBFactory | null {
  if (explicit !== undefined) return explicit;
  return typeof indexedDB !== 'undefined' ? indexedDB : null;
}

function formatReportText(
  entries: readonly CrashLogEntry[],
  maxEntries: number,
  meta?: CrashReportMeta,
): string {
  const version = scrubCrashText(meta?.appVersion ?? 'unknown', 48) || 'unknown';
  const mode = scrubCrashText(meta?.mode ?? 'unknown', 48) || 'unknown';
  const lines: string[] = [
    '3DAnywhere Error Report',
    `Version: ${version}`,
    `Mode: ${mode}`,
    `Entries: ${String(entries.length)} / ${String(maxEntries)}`,
    'Privacy: local paths, emails, and IPs removed',
    '',
  ];
  if (entries.length === 0) {
    lines.push('No errors recorded.');
  } else {
    for (const entry of entries) {
      lines.push(`[${entry.ts}] [${entry.source}:${entry.boundary}] ${entry.message}`);
      if (entry.stack) {
        const stackLines = entry.stack.split('\n').slice(0, 6);
        for (const sline of stackLines) {
          lines.push(`  ${sline}`);
        }
      }
    }
  }
  return scrubCrashText(lines.join('\n'), 16 * 1024);
}

async function readAllIdbEntries(
  db: IDBDatabase,
  maxEntries: number,
): Promise<readonly CrashLogEntry[] | null> {
  try {
    const tx = db.transaction(CRASH_LOG_STORE, 'readonly');
    const done = txPromise(tx);
    const req = tx.objectStore(CRASH_LOG_STORE).getAll();
    const all = (await reqPromise(req)) as CrashLogEntry[];
    await done;
    return trimMemory(all, maxEntries);
  } catch {
    return null;
  }
}

async function writeIdbCrashEntry(
  db: IDBDatabase,
  entry: CrashLogEntry,
  maxEntries: number,
  fallbackId: number | undefined,
): Promise<CrashLogEntry | null> {
  try {
    const tx = db.transaction(CRASH_LOG_STORE, 'readwrite');
    const done = txPromise(tx);
    const store = tx.objectStore(CRASH_LOG_STORE);
    const insertedId = await new Promise<IDBValidKey>((resolve, reject) => {
      const addReq = store.add(entry);
      addReq.onsuccess = () => {
        const keysReq = store.getAllKeys();
        keysReq.onsuccess = () => {
          const keys = keysReq.result;
          if (keys.length > maxEntries) {
            for (const key of keys.slice(0, keys.length - maxEntries)) {
              store.delete(key);
            }
          }
          resolve(addReq.result);
        };
        keysReq.onerror = () => {
          reject(keysReq.error ?? new Error('Failed to trim crash log entries'));
        };
      };
      addReq.onerror = () => {
        reject(addReq.error ?? new Error('Failed to insert crash log entry'));
      };
    });
    await done;
    return {
      ...entry,
      id: typeof insertedId === 'number' ? insertedId : fallbackId,
    };
  } catch {
    return null;
  }
}

/** Creates an IndexedDB-backed local crash log ring buffer capped at `maxEntries` (default 50). */
export function createCrashLogStore(options: CrashLogStoreOptions = {}): CrashLogStore {
  const maxEntries = Math.max(1, options.maxEntries ?? CRASH_LOG_MAX_ENTRIES);
  const dbName = options.dbName ?? CRASH_LOG_DB_NAME;
  const idbFactory = resolveIdbFactory(options.indexedDB);

  let memoryEntries: CrashLogEntry[] = [];
  let memorySeq = 1;
  let dbPromise: Promise<IDBDatabase | null> | null = null;

  const getDb = (): Promise<IDBDatabase | null> => {
    if (!idbFactory) return Promise.resolve(null);
    dbPromise ??= openCrashDb(idbFactory, dbName).catch(() => null);
    return dbPromise;
  };

  const recordToMemory = (entry: CrashLogEntry): CrashLogEntry => {
    const withId: CrashLogEntry = { ...entry, id: memorySeq++ };
    memoryEntries = trimMemory([...memoryEntries, withId], maxEntries);
    return withId;
  };

  const list = async (): Promise<readonly CrashLogEntry[]> => {
    const db = await getDb();
    if (!db) return memoryEntries;
    const rows = await readAllIdbEntries(db, maxEntries);
    if (!rows) return memoryEntries;
    memoryEntries = [...rows];
    return rows;
  };

  return {
    record: async (input) => {
      const entry = normalizeEntry(input);
      const memSaved = recordToMemory(entry);
      const db = await getDb();
      if (!db) return memSaved;
      return (await writeIdbCrashEntry(db, entry, maxEntries, memSaved.id)) ?? memSaved;
    },
    list,
    count: async () => (await list()).length,
    clear: async () => {
      memoryEntries = [];
      const db = await getDb();
      if (!db) return;
      try {
        const tx = db.transaction(CRASH_LOG_STORE, 'readwrite');
        const done = txPromise(tx);
        tx.objectStore(CRASH_LOG_STORE).clear();
        await done;
      } catch {
        // Ignore IDB clear failure; in-memory mirror is already cleared.
      }
    },
    formatReport: async (meta) => formatReportText(await list(), maxEntries, meta),
  };
}

let appCrashLog: CrashLogStore | null = null;

/** Shared IndexedDB-backed local crash log (max 50 entries, no server). */
export function getAppCrashLog(): CrashLogStore {
  appCrashLog ??= createCrashLogStore();
  return appCrashLog;
}
