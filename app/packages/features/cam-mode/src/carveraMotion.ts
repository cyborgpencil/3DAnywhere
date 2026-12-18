import { MAKERA_FRAME_TYPE, encodeMakeraFrame } from './carveraProtocol';
import type { CarveraWireMode } from './carveraTransport';

export type CarveraAxis = 'X' | 'Y' | 'Z' | 'A';

export const CARVERA_RT = {
  STATUS: 0x3f,
  HOLD: 0x21,
  RESUME: 0x7e,
  ESTOP: 0x18,
  CANCEL: 0x19,
  JOG_KEEPALIVE: 0x1a,
} as const;

export const CARVERA_JOG_STEPS_MM = [0.1, 1, 10, 50] as const;
export const CARVERA_CONTINUOUS_JOG_KEEPALIVE_MS = 200;
export const CARVERA_MAX_PROBE_FEED = 100;
export const CARVERA_AIR_LASER_OFFSET_MM = { x: 0, y: 0, z: -7.0 } as const;
export const CARVERA_LASER_TEST_POWER = 0.01;

export type CarveraProbeMCode =
  'M460' | 'M461' | 'M462' | 'M463' | 'M464' | 'M465' | 'M466' | 'M467' | 'M468' | 'M469';

export type CarveraProbeCycleDef = {
  readonly code: CarveraProbeMCode;
  readonly label: string;
};

export const CARVERA_PROBE_CYCLES: readonly CarveraProbeCycleDef[] = [
  { code: 'M460', label: 'M460 Z Surface' },
  { code: 'M461', label: 'M461 Bore Center' },
  { code: 'M462', label: 'M462 Boss Center' },
  { code: 'M463', label: 'M463 X Edge' },
  { code: 'M464', label: 'M464 Y Edge' },
  { code: 'M465', label: 'M465 Corner' },
  { code: 'M466', label: 'M466 X/Y Angle' },
  { code: 'M467', label: 'M467 Web Center' },
  { code: 'M468', label: 'M468 Pocket' },
  { code: 'M469', label: 'M469 Auto-Level Grid' },
] as const;

export type CarveraSwitchId =
  'powerfan' | 'spindlefan' | 'light' | 'toolsensor' | 'probecharger' | 'extendout' | 'beep';

export type CarveraSwitchDef = {
  readonly id: CarveraSwitchId;
  readonly label: string;
  readonly onCode: string;
  readonly offCode: string;
};

/** Carvera Air (CA1) M801-M862 auxiliary switch mappings. */
export const CARVERA_AIR_SWITCHES: readonly CarveraSwitchDef[] = [
  { id: 'powerfan', label: 'Power Fan', onCode: 'M801', offCode: 'M802' },
  { id: 'spindlefan', label: 'Spindle Fan', onCode: 'M811', offCode: 'M812' },
  { id: 'light', label: 'Work Light', onCode: 'M821', offCode: 'M822' },
  { id: 'toolsensor', label: 'Tool Sensor', onCode: 'M831', offCode: 'M832' },
  { id: 'probecharger', label: 'Probe Charger', onCode: 'M841', offCode: 'M842' },
  { id: 'extendout', label: 'Chip Clear', onCode: 'M851', offCode: 'M852' },
  { id: 'beep', label: 'Beep', onCode: 'M861', offCode: 'M862' },
] as const;

export type CarveraLaserGoggleChecklist = {
  readonly gogglesWorn: boolean;
  readonly enclosureClear: boolean;
  readonly stopUnderstood: boolean;
};

export function emptyLaserGoggleChecklist(): CarveraLaserGoggleChecklist {
  return { gogglesWorn: false, enclosureClear: false, stopUnderstood: false };
}

export function isLaserGoggleChecklistComplete(c: CarveraLaserGoggleChecklist): boolean {
  return c.gogglesWorn && c.enclosureClear && c.stopUnderstood;
}

export function buildContinuousJogCommand(
  axis: CarveraAxis,
  direction: 1 | -1,
  feedMmMin = 600,
): string {
  const clampedFeed = Math.max(10, Math.min(3000, Math.round(feedMmMin)));
  const signedDist = direction > 0 ? '1000' : '-1000';
  return `$J -c ${axis}${signedDist} F${String(clampedFeed)}`;
}

/** Keepalive bytes sent <400 ms during continuous jog: `? + Ctrl-Z` (makera) or `?1` (smoothie). */
export function buildJogKeepaliveBytes(wireMode: CarveraWireMode): Uint8Array {
  if (wireMode === 'smoothie') {
    return new Uint8Array([CARVERA_RT.STATUS, 0x31]);
  }
  const statusFrame = encodeMakeraFrame(
    MAKERA_FRAME_TYPE.REALTIME,
    new Uint8Array([CARVERA_RT.STATUS]),
  );
  const keepaliveFrame = encodeMakeraFrame(
    MAKERA_FRAME_TYPE.REALTIME,
    new Uint8Array([CARVERA_RT.JOG_KEEPALIVE]),
  );
  const combined = new Uint8Array(statusFrame.length + keepaliveFrame.length);
  combined.set(statusFrame, 0);
  combined.set(keepaliveFrame, statusFrame.length);
  return combined;
}

export function buildG53MoveCommand(
  coords: {
    readonly x?: number | undefined;
    readonly y?: number | undefined;
    readonly z?: number | undefined;
    readonly a?: number | undefined;
  },
  feedMmMin?: number,
): string {
  const parts: string[] = [];
  if (coords.x !== undefined && Number.isFinite(coords.x)) {
    parts.push(`X${String(Number(coords.x.toFixed(3)))}`);
  }
  if (coords.y !== undefined && Number.isFinite(coords.y)) {
    parts.push(`Y${String(Number(coords.y.toFixed(3)))}`);
  }
  if (coords.z !== undefined && Number.isFinite(coords.z)) {
    parts.push(`Z${String(Number(coords.z.toFixed(3)))}`);
  }
  if (coords.a !== undefined && Number.isFinite(coords.a)) {
    parts.push(`A${String(Number(coords.a.toFixed(3)))}`);
  }
  if (parts.length === 0) {
    throw new Error('G53 move requires at least one finite axis coordinate.');
  }
  if (feedMmMin !== undefined && Number.isFinite(feedMmMin)) {
    const clampedFeed = Math.max(10, Math.min(3000, Math.round(feedMmMin)));
    return `G53 G1 ${parts.join(' ')} F${String(clampedFeed)}`;
  }
  return `G53 G0 ${parts.join(' ')}`;
}

export function buildStepperCommand(action: 'enable' | 'disable' | 'disable-m84'): string {
  if (action === 'enable') return 'M17';
  return action === 'disable-m84' ? 'M84' : 'M18';
}

/** Carvera Air has no ATC; always emit M490.2 (never M490.4). */
export function buildManualToolChangeCommand(toolNum?: number): string {
  if (toolNum === undefined || !Number.isFinite(toolNum)) return 'M490.2';
  const clamped = Math.max(0, Math.min(999999, Math.round(toolNum)));
  return `M490.2 T${String(clamped)}`;
}

export function buildToolLengthProbeCommand(): string {
  return 'M491';
}

export function buildCarveraProbeMCode(code: CarveraProbeMCode, feedMmMin = 80): string {
  const clampedFeed = Math.max(10, Math.min(CARVERA_MAX_PROBE_FEED, Math.round(feedMmMin)));
  return `${code} F${String(clampedFeed)}`;
}

export function buildSwitchCommand(id: CarveraSwitchId, on: boolean): string {
  const def = CARVERA_AIR_SWITCHES.find((s) => s.id === id);
  if (!def) {
    throw new Error(`Unknown Carvera Air switch: ${id}`);
  }
  return on ? def.onCode : def.offCode;
}

export function buildPowerCommand(rail: 12 | 24, on: boolean): string {
  return `power ${on ? 'on' : 'off'} ${String(rail)}`;
}

export function buildSleepCommand(): string {
  return 'sleep';
}

export function buildLaserCommand(
  action: 'enable' | 'disable' | 'test-on' | 'test-off' | 'scale',
  scale?: number,
): string {
  switch (action) {
    case 'enable':
      return 'M321';
    case 'disable':
      return 'M322';
    case 'test-on':
      return `M323 S${String(CARVERA_LASER_TEST_POWER)}`;
    case 'test-off':
      return 'M324';
    case 'scale': {
      const s = Math.max(0.01, Math.min(1.0, scale ?? 1.0));
      return `M325 S${s.toFixed(2)}`;
    }
  }
}
