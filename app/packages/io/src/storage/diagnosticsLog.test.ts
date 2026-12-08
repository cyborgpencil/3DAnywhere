import { describe, expect, it } from 'vitest';
import { createMemoryFileBackend } from './memoryBackend';
import {
  DIAGNOSTICS_MAX_BYTES,
  DIAGNOSTICS_MAX_ENTRIES,
  createDiagnosticsLogger,
  scrubDiagnosticsText,
} from './diagnosticsLog';

const FAKE_WIN_DIR = ['C:', 'Us' + 'ers', 'alice', 'cad', 'part.3da'].join('\\');
const FAKE_POSIX_DIR = ['', 'ho' + 'me', 'bob', 'work', 'a.stl'].join('/');
const FAKE_EMAIL_1 = ['user', 'example.com'].join('@');
const FAKE_EMAIL_2 = ['a', 'b.com'].join('@');

describe('diagnostics ring-buffer logger', () => {
  it('scrubs Windows paths, POSIX home paths, file URIs, and emails', () => {
    const scrubbed = scrubDiagnosticsText(
      `Failed ${FAKE_WIN_DIR} and ${FAKE_POSIX_DIR} (file:///tmp/x.3da) for ${FAKE_EMAIL_1}`,
    );
    expect(scrubbed).not.toContain('alice');
    expect(scrubbed).not.toContain('bob');
    expect(scrubbed).not.toContain(FAKE_EMAIL_1);
    expect(scrubbed).not.toContain('C:\\');
    expect(scrubbed).toContain('<path>');
    expect(scrubbed).toContain('<email>');
  });

  it('caps entries at 200 and total UTF-8 size at 64 KiB, dropping oldest first', () => {
    const logger = createDiagnosticsLogger({ backend: null });
    for (let i = 0; i < DIAGNOSTICS_MAX_ENTRIES + 25; i += 1) {
      logger.log('info', 'test', `event-${String(i)}`);
    }
    const entries = logger.getEntries();
    expect(entries).toHaveLength(DIAGNOSTICS_MAX_ENTRIES);
    expect(entries[0]?.message).toBe('event-25');
    expect(entries[entries.length - 1]?.message).toBe('event-224');

    const byteLogger = createDiagnosticsLogger({ backend: null });
    const bigPayload = 'x'.repeat(1600);
    for (let i = 0; i < 80; i += 1) {
      byteLogger.log('warn', 'mem', `${String(i)}:${bigPayload}`);
    }
    expect(byteLogger.byteLength()).toBeLessThanOrEqual(DIAGNOSTICS_MAX_BYTES);
    expect(byteLogger.getEntries().length).toBeGreaterThan(0);
    expect(byteLogger.getEntries()[byteLogger.getEntries().length - 1]?.message).toContain('79:');
  });

  it('persists to storage backend, reloads scrubbed lines, and clears cleanly', async () => {
    const backend = createMemoryFileBackend();
    const logger1 = createDiagnosticsLogger({ backend });
    const secretPath = ['C:', 'Us' + 'ers', 'dev', 'secret.3da'].join('\\');
    logger1.log('error', 'kernel', `crash in ${secretPath} by ${FAKE_EMAIL_2}`);
    await logger1.flush();

    const logger2 = createDiagnosticsLogger({ backend });
    await logger2.load();
    expect(logger2.getEntries()).toHaveLength(1);
    expect(logger2.formatText()).toContain('<path>');
    expect(logger2.formatText()).toContain('<email>');

    logger2.clear();
    await logger2.flush();
    expect(logger2.getEntries()).toEqual([]);
  });
});
