import { crc16Ccitt } from './camSerialTransport';
import { CARVERA_AIR_MAX_RPM } from './gcodePost';

export { CARVERA_AIR_MAX_RPM };
export const CARVERA_FTDI_VID = 0x0403;
export const CARVERA_FTDI_PID = 0x6001;
export const CARVERA_DEFAULT_BAUD = 115200;
export const CARVERA_TCP_PORT = 2222;
export const CARVERA_UDP_DISCOVERY_PORT = 3333;
export const MAKERA_FRAME_HEADER = 0x8668;
export const MAKERA_FRAME_FOOTER = 0x55aa;
export const MAKERA_MAX_PAYLOAD_BYTES = 8200;

export const MAKERA_FRAME_TYPE = {
  REALTIME: 0xa1,
  COMMAND: 0xa2,
  FILE_START: 0xb0,
  FILE_MD5: 0xb1,
  FILE_VIEW: 0xb2,
  FILE_DATA: 0xb3,
  FILE_END: 0xb4,
  FILE_CANCEL: 0xb5,
  FILE_RETRY: 0xb6,
  STATUS: 0x81,
  DIAGNOSE: 0x82,
  TEXT: 0x90,
} as const;

export type MakeraFrameType = (typeof MAKERA_FRAME_TYPE)[keyof typeof MAKERA_FRAME_TYPE];

export type MakeraDecodedFrame = {
  readonly frameType: number;
  readonly payload: Uint8Array;
};

export type CarveraStatusReport = {
  readonly state: string;
  readonly model: string;
  readonly mpos: readonly [number, number, number, number];
  readonly wpos: readonly [number, number, number, number];
  readonly feedMmMin: number;
  readonly spindleRpm: number;
  readonly toolNum: number;
  readonly wcs: string;
  readonly progressPct: number | null;
  readonly halted: boolean;
  readonly raw: string;
};

export type CarveraDiscoveryEntry = {
  readonly name: string;
  readonly host: string;
  readonly port: number;
  readonly busy: boolean;
};

/** Encodes a clean-room Makera framed packet: `0x8668 | len | type | payload | crc16 | 0x55AA`. */
export function encodeMakeraFrame(frameType: number, payload: Uint8Array): Uint8Array {
  if (payload.length > MAKERA_MAX_PAYLOAD_BYTES) {
    throw new Error(`Makera frame payload ${String(payload.length)} exceeds 8200 byte limit.`);
  }
  const innerLen = 1 + payload.length + 2;
  const packet = new Uint8Array(4 + innerLen + 2);
  const view = new DataView(packet.buffer);
  view.setUint16(0, MAKERA_FRAME_HEADER, false);
  view.setUint16(2, innerLen, false);
  packet[4] = frameType & 0xff;
  packet.set(payload, 5);
  const crcInput = packet.subarray(2, 5 + payload.length);
  const crc = crc16Ccitt(crcInput);
  view.setUint16(5 + payload.length, crc, false);
  view.setUint16(7 + payload.length, MAKERA_FRAME_FOOTER, false);
  return packet;
}

/** Decodes consecutive Makera frames from a byte stream and returns any trailing partial tail. */
export function decodeMakeraFrames(buf: Uint8Array): {
  readonly frames: readonly MakeraDecodedFrame[];
  readonly remainder: Uint8Array;
} {
  const frames: MakeraDecodedFrame[] = [];
  let offset = 0;
  while (offset + 8 <= buf.length) {
    const view = new DataView(buf.buffer, buf.byteOffset + offset, buf.byteLength - offset);
    if (view.getUint16(0, false) !== MAKERA_FRAME_HEADER) {
      offset += 1;
      continue;
    }
    const innerLen = view.getUint16(2, false);
    const payloadLen = innerLen - 3;
    const totalLen = 4 + innerLen + 2;
    if (payloadLen < 0 || payloadLen > MAKERA_MAX_PAYLOAD_BYTES) {
      offset += 2;
      continue;
    }
    if (offset + totalLen > buf.length) break;
    const footer = view.getUint16(4 + innerLen, false);
    const expectedCrc = view.getUint16(4 + innerLen - 2, false);
    const actualCrc = crc16Ccitt(buf.subarray(offset + 2, offset + 5 + payloadLen));
    if (footer !== MAKERA_FRAME_FOOTER || expectedCrc !== actualCrc) {
      offset += 2;
      continue;
    }
    frames.push({
      frameType: buf[offset + 4] ?? 0,
      payload: buf.slice(offset + 5, offset + 5 + payloadLen),
    });
    offset += totalLen;
  }
  return { frames, remainder: buf.slice(offset) };
}

/** Normalizes `\\` -> `/` and escapes reserved Smoothie characters (` `, `?`, `&`, `!`, `~`) in remote paths. */
export function escapeSmoothiePath(raw: string): string {
  return raw
    .replaceAll('\\', '/')
    .replaceAll(' ', '\x01')
    .replaceAll('?', '\x02')
    .replaceAll('&', '\x03')
    .replaceAll('!', '\x04')
    .replaceAll('~', '\x05');
}

/** Canonical path escaper shared across Makera and Smoothie upload, delete (`rm`), and `play`. */
export const escapeCarveraPath = escapeSmoothiePath;

/** Reverses `escapeCarveraPath` back into human-readable characters for UI display. */
export function unescapeCarveraPath(escaped: string): string {
  return escaped
    .replaceAll('\x01', ' ')
    .replaceAll('\x02', '?')
    .replaceAll('\x03', '&')
    .replaceAll('\x04', '!')
    .replaceAll('\x05', '~');
}

/** Builds a safe `/sd/gcodes/<slug>.nc` destination path from a project name. */
export function sanitizeSdGcodePath(projectName?: string): string {
  const base = (projectName ?? 'cam_job')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  const stem = base.length > 0 ? base.replace(/\.nc$/i, '') : 'cam_job';
  return `/sd/gcodes/${stem}.nc`;
}

function parseQuad(raw: string | undefined): readonly [number, number, number, number] {
  if (!raw) return [0, 0, 0, 0];
  const nums = raw.split(',').map((s) => Number(s));
  return [nums[0] || 0, nums[1] || 0, nums[2] || 0, nums[3] || 0];
}

/** Parses Carvera bracketed status lines across Community FW 2.2.0c and 2.3.0c field layouts. */
export function parseCarveraStatusReport(raw: string): CarveraStatusReport | null {
  const start = raw.indexOf('<');
  const end = raw.lastIndexOf('>');
  if (start < 0 || end <= start) return null;
  const tokens = raw.slice(start + 1, end).split('|');
  const state = tokens[0]?.trim() || 'Idle';
  const fields = new Map<string, string>();
  for (let i = 1; i < tokens.length; i += 1) {
    const part = tokens[i] ?? '';
    const colon = part.indexOf(':');
    if (colon > 0) fields.set(part.slice(0, colon), part.slice(colon + 1));
  }
  const fVals = (fields.get('F') ?? '').split(',');
  const sVals = (fields.get('S') ?? '').split(',');
  const tVals = (fields.get('T') ?? '').split(',');
  const pVals = (fields.get('P') ?? '').split(',');
  const cVals = (fields.get('C') ?? '').split(',');
  const hVal = Number(fields.get('H') ?? '0');
  const pct = pVals[1] !== undefined && pVals[1] !== '' ? Number(pVals[1]) : null;
  return {
    state,
    model: cVals[0]?.trim() || 'CA1',
    mpos: parseQuad(fields.get('MPos')),
    wpos: parseQuad(fields.get('WPos')),
    feedMmMin: Number(fVals[0] ?? 0) || 0,
    spindleRpm: Number(sVals[0] ?? 0) || 0,
    toolNum: Number(tVals[0] ?? 0) || 0,
    wcs: fields.get('G')?.trim() || 'G54',
    progressPct: pct !== null && Number.isFinite(pct) ? pct : null,
    halted: state.toLowerCase().includes('alarm') || (Number.isFinite(hVal) && hVal !== 0),
    raw,
  };
}

/** Parses UDP port 3333 ASCII discovery beacon `<name>,<host>,<port>,<busy>`. */
export function parseCarveraDiscoveryLine(raw: string): CarveraDiscoveryEntry | null {
  const parts = raw.trim().split(',');
  if (parts.length < 4) return null;
  const port = Number(parts[2]);
  if (!parts[0] || !parts[1] || !Number.isFinite(port)) return null;
  return { name: parts[0].trim(), host: parts[1].trim(), port, busy: parts[3]?.trim() === '1' };
}

export function buildJogCommand(axis: 'X' | 'Y' | 'Z' | 'A', delta: number, feed = 1000): string {
  return `$J ${axis}${String(Number(delta.toFixed(3)))} F${String(Math.max(10, Math.round(feed)))}`;
}

export function buildSpindleCommand(enable: boolean, rpm: number): string {
  if (!enable || rpm <= 0) return 'M5';
  const clamped = Math.max(0, Math.min(CARVERA_AIR_MAX_RPM, Math.round(rpm)));
  return `M3 S${String(clamped)}`;
}

export function buildSetZeroCommand(axes: 'XY' | 'Z' | 'XYZ' | 'A'): string {
  if (axes === 'XY') return 'G10 L20 P0 X0 Y0';
  if (axes === 'Z') return 'G10 L20 P0 Z0';
  if (axes === 'A') return 'G10 L20 P0 A0';
  return 'G10 L20 P0 X0 Y0 Z0';
}

export function buildToolChangeCommand(toolNumber: number): string {
  const t = Math.max(-1, Math.min(999999, Math.round(toolNumber)));
  return `M6 T${String(t)}`;
}

export function buildProbeCommand(
  kind: 'z' | 'xyz' | 'autolevel' | 'clear-level' | '3d-center',
): string {
  switch (kind) {
    case 'z':
      return 'M495';
    case 'xyz':
      return 'M495.3';
    case 'autolevel':
      return 'M495 O0 A60 B40 I4 J4 H3 P1';
    case 'clear-level':
      return 'M370';
    case '3d-center':
      return 'M461';
  }
}

export function buildConfigSetCommand(key: string, value: string): string {
  return `config-set sd ${key.trim()} ${value.trim()}`;
}

/** Safety gate preventing jog or job start when direct send is off, halted, or unconfirmed. */
export function canExecuteMachineMotion(args: {
  readonly directSendAllowed: boolean;
  readonly presenceConfirmed: boolean;
  readonly status: Pick<CarveraStatusReport, 'halted' | 'state'>;
  readonly requirePresence?: boolean | undefined;
}): { readonly ok: boolean; readonly reason: string | null } {
  if (!args.directSendAllowed) {
    return { ok: false, reason: 'Machine control & direct send gated OFF (camDirectSend=false).' };
  }
  if (args.status.halted || args.status.state.toLowerCase().includes('alarm')) {
    return {
      ok: false,
      reason: 'Machine is halted or in Alarm; Unlock ($X) or clear fault first.',
    };
  }
  if (args.requirePresence && !args.presenceConfirmed) {
    return { ok: false, reason: 'Confirm physical presence at the Carvera Air before Play.' };
  }
  return { ok: true, reason: null };
}
