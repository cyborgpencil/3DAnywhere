import { createOpfsFileBackend, isOpfsSupported } from './opfsBackend';
import type { RawFileBackend } from './types';

export const DIAGNOSTICS_MAX_ENTRIES = 200;
export const DIAGNOSTICS_MAX_BYTES = 64 * 1024;
export const DIAGNOSTICS_LOG_FILE = 'diagnostics.log';

export type DiagnosticsLevel = 'info' | 'warn' | 'error';

export type DiagnosticsEntry = {
  readonly ts: string;
  readonly level: DiagnosticsLevel;
  readonly source: string;
  readonly message: string;
};

export type DiagnosticsLoggerOptions = {
  readonly backend?: RawFileBackend | null | undefined;
  readonly fileName?: string | undefined;
  readonly maxEntries?: number | undefined;
  readonly maxBytes?: number | undefined;
};

export type DiagnosticsLogger = {
  readonly log: (level: DiagnosticsLevel, source: string, message: string) => void;
  readonly getEntries: () => readonly DiagnosticsEntry[];
  readonly formatText: () => string;
  readonly byteLength: () => number;
  readonly clear: () => void;
  readonly load: () => Promise<void>;
  readonly flush: () => Promise<void>;
  readonly subscribe: (listener: () => void) => () => void;
};

const UTF8_ENCODER = new TextEncoder();

/** Strips local filesystem paths, file URIs, and email addresses before persisting or displaying logs. */
export function scrubDiagnosticsText(raw: string): string {
  return raw
    .replace(/file:\/\/\/[^\s"'<>]+/gi, '<path>')
    .replace(/[A-Za-z]:\\[^\s"'<>]+/g, '<path>')
    .replace(/[A-Za-z]:\/[^\s"'<>]+/g, '<path>')
    .replace(/\/(?:Users|home)\/[^\s"'<>]+/g, '<path>')
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '<email>')
    .replace(/\r?\n/g, ' ')
    .trim();
}

function formatEntryLine(entry: DiagnosticsEntry): string {
  return `[${entry.ts}] [${entry.level}] [${entry.source}] ${entry.message}`;
}

function measureUtf8Bytes(text: string): number {
  return UTF8_ENCODER.encode(text).byteLength;
}

function parseEntryLine(line: string): DiagnosticsEntry | null {
  const match = /^\[([^\]]+)\]\s+\[(info|warn|error)\]\s+\[([^\]]+)\]\s*(.*)$/.exec(line);
  if (!match) {
    return null;
  }
  const ts = match[1];
  const level = match[2] as DiagnosticsLevel;
  const source = match[3];
  const message = match[4] ?? '';
  if (!ts || !source) {
    return null;
  }
  return {
    ts,
    level,
    source: scrubDiagnosticsText(source),
    message: scrubDiagnosticsText(message),
  };
}

function trimRingBuffer(
  entries: DiagnosticsEntry[],
  maxEntries: number,
  maxBytes: number,
): DiagnosticsEntry[] {
  while (entries.length > maxEntries) {
    entries.shift();
  }
  while (
    entries.length > 0 &&
    measureUtf8Bytes(entries.map(formatEntryLine).join('\n')) > maxBytes
  ) {
    entries.shift();
  }
  return entries;
}

function defaultDiagnosticsBackend(): RawFileBackend | null {
  return isOpfsSupported() ? createOpfsFileBackend({ rootDirName: '3danywhere-diag' }) : null;
}

/** Creates a scrubbed 200-entry / 64 KiB ring-buffer diagnostics logger backed by OPFS when available. */
export function createDiagnosticsLogger(options: DiagnosticsLoggerOptions = {}): DiagnosticsLogger {
  const backend = options.backend === undefined ? defaultDiagnosticsBackend() : options.backend;
  const fileName = options.fileName ?? DIAGNOSTICS_LOG_FILE;
  const maxEntries = options.maxEntries ?? DIAGNOSTICS_MAX_ENTRIES;
  const maxBytes = options.maxBytes ?? DIAGNOSTICS_MAX_BYTES;
  let entries: DiagnosticsEntry[] = [];
  const listeners = new Set<() => void>();
  let pendingWrite: Promise<void> = Promise.resolve();

  const notify = (): void => {
    for (const listener of [...listeners]) {
      listener();
    }
  };

  const enqueuePersist = (content: string): void => {
    if (!backend) {
      return;
    }
    pendingWrite = pendingWrite
      .then(async () => {
        if (content.length === 0) {
          await backend.remove(fileName);
        } else {
          await backend.writeText(fileName, content);
        }
      })
      .catch(() => undefined);
  };

  const formatText = (): string => entries.map(formatEntryLine).join('\n');

  return {
    log: (level, source, message) => {
      const next: DiagnosticsEntry = {
        ts: new Date().toISOString(),
        level,
        source: scrubDiagnosticsText(source) || 'app',
        message: scrubDiagnosticsText(message) || 'Unknown event',
      };
      entries = trimRingBuffer([...entries, next], maxEntries, maxBytes);
      enqueuePersist(formatText());
      notify();
    },
    getEntries: () => entries,
    formatText,
    byteLength: () => measureUtf8Bytes(formatText()),
    clear: () => {
      entries = [];
      enqueuePersist('');
      notify();
    },
    load: async () => {
      if (!backend) {
        return;
      }
      const raw = await backend.readText(fileName).catch(() => null);
      if (!raw) {
        return;
      }
      const loaded = raw
        .split(/\r?\n/)
        .map(parseEntryLine)
        .filter((item): item is DiagnosticsEntry => item !== null);
      entries = trimRingBuffer([...loaded, ...entries], maxEntries, maxBytes);
      notify();
    },
    flush: async () => {
      await pendingWrite;
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

let sharedLogger: DiagnosticsLogger | null = null;

/** Shared browser diagnostics logger instance with OPFS ring-buffer persistence when supported. */
export function getAppDiagnosticsLogger(): DiagnosticsLogger {
  if (!sharedLogger) {
    sharedLogger = createDiagnosticsLogger();
    void sharedLogger.load();
  }
  return sharedLogger;
}
