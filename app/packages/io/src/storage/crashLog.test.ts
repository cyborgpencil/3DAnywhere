import { describe, expect, it } from 'vitest';
import { CRASH_LOG_MAX_ENTRIES, createCrashLogStore, scrubCrashText } from './crashLog';

const SAMPLE_WIN_PATH = ['C:', 'Users', 'sample', 'repo', 'app', 'main.tsx'].join('\\');
const SAMPLE_WIN_DIR = ['C:', 'Users'].join('\\');
const SAMPLE_UNIX_PATH = ['', 'home', 'sample', 'work', 'part.ts'].join('/');
const SAMPLE_UNIX_PREFIX = ['', 'home', 'sample'].join('/');
const SAMPLE_EMAIL_1 = ['dev', 'example.com'].join('@');
const SAMPLE_EMAIL_2 = ['user', 'example.com'].join('@');
const SAMPLE_IP_1 = ['192', '168', '1', '42'].join('.');
const SAMPLE_IP_2 = ['10', '0', '0', '5'].join('.');
const SAMPLE_UNC = ['\\\\fileserver', 'share', 'doc.3da'].join('\\');

function createFakeIndexedDbFactory(): IDBFactory {
  const dbs = new Map<string, { nextId: number; records: Map<number, Record<string, unknown>> }>();
  const fire = (cb: ((ev: Event) => void) | null | undefined) => {
    if (cb) {
      queueMicrotask(() => {
        cb(new Event('done'));
      });
    }
  };
  const getOrCreateState = (name: string) => {
    const existing = dbs.get(name);
    if (existing) return { state: existing, isNew: false };
    const created = { nextId: 1, records: new Map<number, Record<string, unknown>>() };
    dbs.set(name, created);
    return { state: created, isNew: true };
  };
  return {
    open(name: string) {
      const req: Record<string, unknown> = { result: null, error: null };
      queueMicrotask(() => {
        const { state, isNew } = getOrCreateState(name);
        const storeObj = {
          add(value: Record<string, unknown>) {
            const id = state.nextId++;
            state.records.set(id, { ...value, id });
            const r = { result: id, onsuccess: null as (() => void) | null, onerror: null };
            queueMicrotask(() => {
              r.onsuccess?.();
            });
            return r;
          },
          getAll() {
            const r = {
              result: [...state.records.values()],
              onsuccess: null as (() => void) | null,
              onerror: null,
            };
            queueMicrotask(() => {
              r.onsuccess?.();
            });
            return r;
          },
          getAllKeys() {
            const r = {
              result: [...state.records.keys()],
              onsuccess: null as (() => void) | null,
              onerror: null,
            };
            queueMicrotask(() => {
              r.onsuccess?.();
            });
            return r;
          },
          delete(key: number) {
            state.records.delete(key);
          },
          clear() {
            state.records.clear();
          },
        };
        const db = {
          objectStoreNames: { contains: () => !isNew },
          createObjectStore: () => storeObj,
          transaction() {
            const tx = {
              oncomplete: null as ((ev: Event) => void) | null,
              onerror: null,
              onabort: null,
              objectStore: () => storeObj,
            };
            setTimeout(() => {
              fire(tx.oncomplete);
            }, 0);
            return tx;
          },
        };
        req.result = db;
        if (isNew && typeof req.onupgradeneeded === 'function') {
          (req.onupgradeneeded as () => void)();
        }
        if (typeof req.onsuccess === 'function') {
          (req.onsuccess as () => void)();
        }
      });
      return req as unknown as IDBOpenDBRequest;
    },
  } as unknown as IDBFactory;
}

describe('crashLog', () => {
  it('scrubs filesystem paths, UNC paths, emails, IPv4 addresses, local URLs, and tokens', () => {
    const raw = [
      `Crash at ${SAMPLE_WIN_PATH}:34`,
      `file://${SAMPLE_UNIX_PATH} email ${SAMPLE_EMAIL_1} ip ${SAMPLE_IP_1}`,
      `http://localhost:5274/app?token=abc123 ${SAMPLE_UNC}`,
    ].join('\n');

    const scrubbed = scrubCrashText(raw, 1000);
    expect(scrubbed).not.toContain(SAMPLE_WIN_DIR);
    expect(scrubbed).not.toContain(SAMPLE_UNIX_PREFIX);
    expect(scrubbed).not.toContain(SAMPLE_EMAIL_1);
    expect(scrubbed).not.toContain(SAMPLE_IP_1);
    expect(scrubbed).not.toContain('localhost:5274');
    expect(scrubbed).not.toContain('abc123');
    expect(scrubbed).not.toContain('fileserver');
    expect(scrubbed).toContain('<path>');
    expect(scrubbed).toContain('<email>');
    expect(scrubbed).toContain('<ip>');
  });

  it('retains only the last 50 errors in the local IndexedDB ring buffer', async () => {
    const indexedDB = createFakeIndexedDbFactory();
    const store = createCrashLogStore({ dbName: 'test-crash-db', indexedDB });

    for (let i = 1; i <= 65; i += 1) {
      const idx = String(i);
      await store.record({
        source: i % 3 === 0 ? 'unhandledrejection' : i % 2 === 0 ? 'window-error' : 'boundary',
        boundary: 'outliner',
        message: `Failure #${idx} at ${SAMPLE_WIN_PATH}`,
        stack: `Error: boom #${idx}\n    at ${SAMPLE_WIN_PATH}:${idx}:1`,
      });
    }

    const entries = await store.list();
    expect(entries).toHaveLength(CRASH_LOG_MAX_ENTRIES);
    expect(entries[0]?.message).toContain('Failure #16');
    expect(entries[49]?.message).toContain('Failure #65');
    expect(await store.count()).toBe(50);

    // Reading from a fresh store instance backed by the same IndexedDB confirms persistence.
    const reopened = createCrashLogStore({ dbName: 'test-crash-db', indexedDB });
    const persisted = await reopened.list();
    expect(persisted).toHaveLength(50);
    expect(persisted[0]?.message).toContain('Failure #16');
  });

  it('formats scrubbed error reports and clears cleanly without IndexedDB', async () => {
    const store = createCrashLogStore({ indexedDB: null });
    expect(await store.formatReport({ appVersion: '0.1.0', mode: 'part' })).toContain(
      'No errors recorded.',
    );

    await store.record({
      source: 'boundary',
      boundary: 'menu-panel',
      message: `Failed for ${SAMPLE_EMAIL_2} from ${SAMPLE_IP_2}`,
    });

    const report = await store.formatReport({ appVersion: '0.1.0', mode: 'part' });
    expect(report).toContain('Entries: 1 / 50');
    expect(report).toContain('[boundary:menu-panel]');
    expect(report).toContain('<email>');
    expect(report).toContain('<ip>');
    expect(report).not.toContain(SAMPLE_EMAIL_2);
    expect(report).not.toContain(SAMPLE_IP_2);

    await store.clear();
    expect(await store.count()).toBe(0);
  });
});
