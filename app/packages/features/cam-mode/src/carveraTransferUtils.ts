import { escapeCarveraPath, unescapeCarveraPath } from './carveraProtocol';
import type { MachineTransportKind } from './carveraTransport';

export const CARVERA_USB_CHUNK_BYTES = 128;
export const CARVERA_WIFI_CHUNK_BYTES = 8192;

export type CarveraSdFileEntry = {
  readonly name: string;
  readonly path: string;
  readonly sizeBytes: number | null;
};

export type CarveraPlayPresenceChecklist = {
  readonly physicallyPresent: boolean;
  readonly setupVerified: boolean;
  readonly clearAndEstopReady: boolean;
};

export function emptyPlayPresenceChecklist(): CarveraPlayPresenceChecklist {
  return { physicallyPresent: false, setupVerified: false, clearAndEstopReady: false };
}

export function isPlayPresenceChecklistComplete(c: CarveraPlayPresenceChecklist): boolean {
  return c.physicallyPresent && c.setupVerified && c.clearAndEstopReady;
}

/** Selects `128 B` over USB serial / WebUSB-FTDI or `8192 B` over the Wi-Fi bridge. */
export function selectCarveraChunkBytes(kind: MachineTransportKind, override?: number): 128 | 8192 {
  if (override !== undefined) {
    return override >= CARVERA_WIFI_CHUNK_BYTES
      ? CARVERA_WIFI_CHUNK_BYTES
      : CARVERA_USB_CHUNK_BYTES;
  }
  return kind === 'ws-bridge' ? CARVERA_WIFI_CHUNK_BYTES : CARVERA_USB_CHUNK_BYTES;
}

/** Encodes an uncompressed QuickLZ Level-1 stream prefixed with Carvera's `\x00\x00` marker. */
export function encodeQuickLzFrame(raw: Uint8Array): Uint8Array {
  const blockSize = 9 + raw.length;
  const out = new Uint8Array(2 + blockSize);
  out[0] = 0x00;
  out[1] = 0x00;
  out[2] = 0x02;
  const view = new DataView(out.buffer);
  view.setUint32(3, blockSize, true);
  view.setUint32(7, raw.length, true);
  out.set(raw, 11);
  return out;
}

/** Parses `ls -e -s` directory output lines into `.nc`/`.lz` entries. */
export function parseCarveraSdList(
  lines: readonly string[],
  dir = '/sd/gcodes',
): CarveraSdFileEntry[] {
  const baseDir = escapeCarveraPath(dir).replace(/\/+$/, '');
  const entries: CarveraSdFileEntry[] = [];
  const seen = new Set<string>();
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || /^ok$/i.test(line) || line.startsWith('<')) continue;
    const match = /^([^\s/].*?)(?:\s+(\d+)\s*B?)?$/.exec(line);
    if (!match?.[1]) continue;
    const rawName = unescapeCarveraPath(match[1].replace(/\/$/, ''));
    if (rawName === '.' || rawName === '..' || match[1].endsWith('/')) continue;
    const fileName = rawName.split('/').pop() ?? rawName;
    if (!fileName || fileName.startsWith('[')) continue;
    const size = match[2] ? Number(match[2]) : null;
    const fullPath = rawName.startsWith('/') ? rawName : `${baseDir}/${fileName}`;
    if (seen.has(fullPath)) continue;
    seen.add(fullPath);
    entries.push({
      name: fileName,
      path: fullPath,
      sizeBytes: size !== null && Number.isFinite(size) ? size : null,
    });
  }
  return entries;
}
