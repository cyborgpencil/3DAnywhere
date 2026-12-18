/** Tolerant parser for Carvera Air `diagnose` and `M119` replies (clean-room, best effort). */

export type CarveraEndstopId = 'x' | 'y' | 'z' | 'a';

export type CarveraDiagnoseReport = {
  /** `true` = end stop hit, `false` = clear, `null` = not reported. */
  readonly endstops: Readonly<Record<CarveraEndstopId, boolean | null>>;
  readonly coverOpen: boolean | null;
  readonly probeTriggered: boolean | null;
  readonly estopPressed: boolean | null;
  readonly frontButtonDown: boolean | null;
  readonly spindleTempC: number | null;
  readonly psuTempC: number | null;
  readonly raw: readonly string[];
};

export const EMPTY_CARVERA_DIAGNOSE: CarveraDiagnoseReport = {
  endstops: { x: null, y: null, z: null, a: null },
  coverOpen: null,
  probeTriggered: null,
  estopPressed: null,
  frontButtonDown: null,
  spindleTempC: null,
  psuTempC: null,
  raw: [],
};

const TRUTHY = new Set(['1', 'true', 'yes', 'on', 'hit', 'triggered', 'pressed', 'down', 'active']);
const FALSY = new Set(['0', 'false', 'no', 'off', 'clear', 'released', 'up', 'inactive']);

function readBool(value: string, openMeansTrue: boolean): boolean | null {
  const v = value.trim().toLowerCase();
  if (openMeansTrue) {
    if (v === 'open') return true;
    if (v === 'closed' || v === 'close') return false;
  } else if (v === 'open') {
    return false;
  }
  if (TRUTHY.has(v)) return true;
  if (FALSY.has(v)) return false;
  return null;
}

function readTemp(value: string): number | null {
  const m = /^(-?\d+(?:\.\d+)?)\s*c?$/i.exec(value.trim());
  if (!m?.[1]) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) ? n : null;
}

const AXIS_KEY = /^([xyza])(?:min|max|end|endstop|home|limit|stop)?$/;

type MutableReport = {
  -readonly [K in keyof CarveraDiagnoseReport]: CarveraDiagnoseReport[K];
};

function applyField(report: MutableReport, key: string, value: string): void {
  const k = key.toLowerCase().replace(/[^a-z0-9]/g, '');
  const axis = AXIS_KEY.exec(k)?.[1] as CarveraEndstopId | undefined;
  if (axis) {
    report.endstops = { ...report.endstops, [axis]: readBool(value, false) };
  } else if (k.includes('cover') || k.includes('door')) {
    report.coverOpen = readBool(value, true);
  } else if (k.includes('probe')) {
    report.probeTriggered = readBool(value, false);
  } else if (k.includes('estop') || k.includes('emergency')) {
    report.estopPressed = readBool(value, false);
  } else if (k.includes('front') || k.includes('button')) {
    report.frontButtonDown = readBool(value, false);
  } else if (k.includes('spindle') && (k.includes('temp') || /c$/i.test(value.trim()))) {
    report.spindleTempC = readTemp(value);
  } else if ((k.includes('psu') || k.includes('power')) && k.includes('temp')) {
    report.psuTempC = readTemp(value);
  }
}

/** Parses `key:value` / `key=value` tokens from diagnose and M119 reply lines; raw lines are always kept. */
export function parseCarveraDiagnose(lines: readonly string[]): CarveraDiagnoseReport {
  const report: MutableReport = { ...EMPTY_CARVERA_DIAGNOSE, raw: [...lines] };
  for (const line of lines) {
    for (const token of line.split(/[\s,;|]+/)) {
      const sep = token.search(/[:=]/);
      if (sep > 0 && sep < token.length - 1) {
        applyField(report, token.slice(0, sep), token.slice(sep + 1));
      }
    }
  }
  return report;
}

/** Plain-language reasons a machine may be halted, read from a diagnose report. */
export function describeCarveraHaltReasons(report: CarveraDiagnoseReport): readonly string[] {
  const reasons: string[] = [];
  for (const axis of ['x', 'y', 'z', 'a'] as const) {
    if (report.endstops[axis] === true) reasons.push(`${axis.toUpperCase()} end stop hit`);
  }
  if (report.coverOpen === true) reasons.push('Cover open');
  if (report.estopPressed === true) reasons.push('E-stop pressed');
  if (report.probeTriggered === true) reasons.push('Z probe triggered');
  return reasons;
}

/** Merges incremental diagnose/M119 fields onto the previous report snapshot. */
export function mergeCarveraDiagnose(
  prev: CarveraDiagnoseReport,
  next: CarveraDiagnoseReport,
): CarveraDiagnoseReport {
  const pick = <T>(a: T | null, b: T | null): T | null => b ?? a;
  return {
    endstops: {
      x: pick(prev.endstops.x, next.endstops.x),
      y: pick(prev.endstops.y, next.endstops.y),
      z: pick(prev.endstops.z, next.endstops.z),
      a: pick(prev.endstops.a, next.endstops.a),
    },
    coverOpen: pick(prev.coverOpen, next.coverOpen),
    probeTriggered: pick(prev.probeTriggered, next.probeTriggered),
    estopPressed: pick(prev.estopPressed, next.estopPressed),
    frontButtonDown: pick(prev.frontButtonDown, next.frontButtonDown),
    spindleTempC: pick(prev.spindleTempC, next.spindleTempC),
    psuTempC: pick(prev.psuTempC, next.psuTempC),
    raw: [...prev.raw, ...next.raw].slice(-40),
  };
}
