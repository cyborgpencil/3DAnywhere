import type {
  CamFixturePresetId,
  CamOperation,
  CamPlateGridKind,
  CamPostFlavor,
  CamProjectData,
  CamSetupRecord,
  CamStockBox,
  CamStockSetup,
  NodeId,
  Vec3Mm,
} from '@3da/core';
import { getMachineProfile } from './machineProfiles';

export const CAM_SAVED_SETUPS_STORAGE_PREFIX = '3da.cam.savedSetups.v1.';
const DEFAULT_FALLBACK_STORAGE_KEY = `${CAM_SAVED_SETUPS_STORAGE_PREFIX}__default__`;
export const CURRENT_PRESERVED_SETUP_ID = 'setup-current-preserved';
export const SMW_FIXTURE_PLATE_SETUP_ID = 'preset-smw-fixture-plate';
export const SMW_FIXTURE_PLATE_DEFAULT_STOCK_Z_MM = 18;

export const SMW_FIXTURE_PLATE_REF_TEXT =
  'SMW Plate Ref: 306 × 222 × 17.8 mm (12.047 × 8.740 × 0.700 in) 6061 alum. (fixture reference, not stock height)';

export const SMW_FIXTURE_PLATE_PRESET: CamSetupRecord = {
  id: SMW_FIXTURE_PLATE_SETUP_ID,
  name: 'SMW Fixture Plate',
  builtIn: true,
  setup: {
    mode: 'fixed',
    marginXyMm: 0,
    marginZTopMm: 0,
    marginZBottomMm: 0,
    fixedSizeMm: { x: 306, y: 222, z: SMW_FIXTURE_PLATE_DEFAULT_STOCK_Z_MM },
    wcsOrigin: 'stock-top-center',
    wcsCode: 'G54',
    machine: 'carvera-air',
    safeZMm: 5,
    stockShape: 'box',
  },
  materialId: 'plywood',
  fixturePreset: 'smw-plate',
  flipped: false,
  showPlateGrid: true,
  plateGridKind: 'inch-quarter-20',
  clamps: '',
  notes:
    'Saunders Machine Works Carvera Air Fixture Tooling Plate: 306 x 222 mm (12.047 x 8.740 in) bed; 17.8 mm (0.700 in) 6061 aluminium fixture ref; 1/4-20 @ 0.75 in or M6 @ 20 mm.',
  operationIds: [],
  operations: [],
};

export type CamSetupSnapshot = {
  readonly setup: CamStockSetup;
  readonly materialId?: string | undefined;
  readonly fixturePreset?: CamFixturePresetId | undefined;
  readonly flipped?: boolean | undefined;
  readonly flipAxis?: 'x' | 'y' | undefined;
  readonly workOffsetMm?: Vec3Mm | undefined;
  readonly showPlateGrid?: boolean | undefined;
  readonly plateGridKind?: CamPlateGridKind | undefined;
  readonly clamps?: string | undefined;
  readonly notes?: string | undefined;
  readonly operations?: readonly CamOperation[] | undefined;
};

export type CamSavedSetupsState = {
  readonly setups: readonly CamSetupRecord[];
  readonly activeSetupId: string;
  readonly migrated?: boolean | undefined;
};

export type CamSavedSetupMutationResult =
  | { readonly ok: true; readonly state: CamSavedSetupsState; readonly target: CamSetupRecord }
  | { readonly ok: false; readonly reason: string };

export type CamStockTravelInfo = {
  readonly exceeds: boolean;
  readonly stockX: number;
  readonly stockY: number;
  readonly travelX: number;
  readonly travelY: number;
  readonly machineName: string;
};

type PersistedPayload = {
  readonly activeSetupId: string;
  readonly setups: readonly CamSetupRecord[];
};

const memoryStore = new Map<string, PersistedPayload>();

let nextSetupSeq = 1;

function createSetupId(prefix = 'setup'): NodeId {
  const stamp = Date.now().toString(36);
  const seq = (nextSetupSeq++).toString(36);
  return `${prefix}-${stamp}-${seq}`;
}

function safeCloneSetup(setup: CamStockSetup): CamStockSetup {
  return {
    ...setup,
    ...(setup.fixedSizeMm ? { fixedSizeMm: { ...setup.fixedSizeMm } } : {}),
  };
}

function safeCloneRecord(rec: CamSetupRecord): CamSetupRecord {
  return {
    ...rec,
    setup: safeCloneSetup(rec.setup),
    operationIds: [...rec.operationIds],
    ...(rec.operations ? { operations: rec.operations.map((op) => ({ ...op })) } : {}),
    ...(rec.workOffsetMm ? { workOffsetMm: { ...rec.workOffsetMm } } : {}),
  };
}

function isBuiltInRecord(rec: CamSetupRecord): boolean {
  return rec.builtIn === true || rec.id === SMW_FIXTURE_PLATE_SETUP_ID;
}

function isCamSetupRecord(raw: unknown): raw is CamSetupRecord {
  if (!raw || typeof raw !== 'object') return false;
  const rec = raw as Record<string, unknown>;
  return (
    typeof rec.id === 'string' &&
    typeof rec.name === 'string' &&
    typeof rec.setup === 'object' &&
    rec.setup !== null
  );
}

function readPayloadByKey(key: string): PersistedPayload | null {
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(key);
      if (raw) {
        const parsed = JSON.parse(raw) as { activeSetupId?: unknown; setups?: unknown };
        if (Array.isArray(parsed.setups) && typeof parsed.activeSetupId === 'string') {
          const valid = parsed.setups.filter(isCamSetupRecord);
          if (valid.length > 0) {
            return {
              activeSetupId: parsed.activeSetupId,
              setups: valid.map(safeCloneRecord),
            };
          }
        }
      }
    }
  } catch {
    // Fall back to in-memory cache when storage is restricted or corrupt.
  }
  return null;
}

function readLocalSetups(projectId: string): PersistedPayload | null {
  const key = `${CAM_SAVED_SETUPS_STORAGE_PREFIX}${projectId}`;
  return readPayloadByKey(key) ?? memoryStore.get(projectId) ?? null;
}

export function clearSavedSetupsMemoryCacheForTests(): void {
  memoryStore.clear();
}

export function persistSavedSetups(projectId: string, state: CamSavedSetupsState): void {
  const userSetups = state.setups.filter((s) => !isBuiltInRecord(s)).map(safeCloneRecord);
  const payload: PersistedPayload = {
    activeSetupId: state.activeSetupId,
    setups: userSetups,
  };
  memoryStore.set(projectId, payload);
  memoryStore.set('__default__', payload);
  const json = JSON.stringify(payload);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(`${CAM_SAVED_SETUPS_STORAGE_PREFIX}${projectId}`, json);
      localStorage.setItem(DEFAULT_FALLBACK_STORAGE_KEY, json);
    }
  } catch {
    // Keep memory cache active even if localStorage quota or permissions fail.
  }
}

export function buildAutoPreservedCurrentSetup(cam: CamProjectData): CamSetupRecord {
  const ops = cam.operations.map((op) => ({ ...op }));
  return {
    id: CURRENT_PRESERVED_SETUP_ID,
    name: 'Current Setup',
    autoPreserved: true,
    setup: safeCloneSetup(cam.setup),
    materialId: 'plywood',
    fixturePreset: 'smw-and-vise',
    flipped: false,
    showPlateGrid: false,
    plateGridKind: 'inch-quarter-20',
    clamps: '',
    notes: '',
    operationIds: ops.map((op) => op.id),
    operations: ops,
    updatedAtIso: new Date().toISOString(),
  };
}

function withBuiltInPreset(userSetups: readonly CamSetupRecord[]): CamSetupRecord[] {
  const filtered = userSetups
    .filter((s) => s.id !== SMW_FIXTURE_PLATE_SETUP_ID)
    .map(safeCloneRecord);
  return [...filtered, safeCloneRecord(SMW_FIXTURE_PLATE_PRESET)];
}

/**
 * Ensures saved setups exist for a project, auto-migrating the active CAM setup
 * into `Current Setup` (`autoPreserved: true`) on first load without overwriting
 * existing work, and keeping the built-in `SMW Fixture Plate` preset always present.
 */
export function ensureSavedSetupsInitialized(args: {
  readonly projectId: string;
  readonly cam: CamProjectData;
}): CamSavedSetupsState {
  const local = readLocalSetups(args.projectId);
  const docUserSetups = (args.cam.setups ?? []).filter((s) => !isBuiltInRecord(s));
  const fallback =
    !local && docUserSetups.length === 0
      ? (readPayloadByKey(DEFAULT_FALLBACK_STORAGE_KEY) ?? memoryStore.get('__default__') ?? null)
      : null;
  const source = local ?? fallback;
  const existingUserSetups =
    source && source.setups.length > 0
      ? source.setups.filter((s) => !isBuiltInRecord(s))
      : docUserSetups;

  if (existingUserSetups.length === 0) {
    const preserved = buildAutoPreservedCurrentSetup(args.cam);
    const state: CamSavedSetupsState = {
      setups: withBuiltInPreset([preserved]),
      activeSetupId: preserved.id,
      migrated: true,
    };
    persistSavedSetups(args.projectId, state);
    return state;
  }

  const setups = withBuiltInPreset(existingUserSetups);
  const preferredId = source?.activeSetupId ?? args.cam.activeSetupId;
  const activeSetupId = setups.some((s) => s.id === preferredId)
    ? (preferredId as string)
    : (setups[0]?.id ?? SMW_FIXTURE_PLATE_SETUP_ID);
  return { setups, activeSetupId, migrated: false };
}

function dedupeSetupName(
  baseName: string,
  existing: readonly CamSetupRecord[],
  ignoreId?: string,
): string {
  const taken = new Set(
    existing.filter((s) => s.id !== ignoreId).map((s) => s.name.trim().toLowerCase()),
  );
  if (!taken.has(baseName.toLowerCase())) return baseName;
  let n = 2;
  while (taken.has(`${baseName} (${String(n)})`.toLowerCase())) n += 1;
  return `${baseName} (${String(n)})`;
}

function applySnapshotToRecord(base: CamSetupRecord, snap: CamSetupSnapshot): CamSetupRecord {
  const ops = snap.operations
    ? snap.operations.map((op) => ({ ...op }))
    : base.operations
      ? base.operations.map((op) => ({ ...op }))
      : [];
  return {
    ...base,
    setup: safeCloneSetup(snap.setup),
    materialId: snap.materialId ?? base.materialId,
    fixturePreset: snap.fixturePreset ?? base.fixturePreset,
    flipped: snap.flipped ?? base.flipped,
    ...(snap.flipAxis !== undefined
      ? { flipAxis: snap.flipAxis }
      : base.flipAxis !== undefined
        ? { flipAxis: base.flipAxis }
        : {}),
    ...(snap.workOffsetMm ? { workOffsetMm: { ...snap.workOffsetMm } } : {}),
    showPlateGrid: snap.showPlateGrid ?? base.showPlateGrid,
    plateGridKind: snap.plateGridKind ?? base.plateGridKind,
    clamps: snap.clamps ?? base.clamps ?? '',
    notes: snap.notes ?? base.notes ?? '',
    operations: ops,
    operationIds: ops.map((op) => op.id),
    updatedAtIso: new Date().toISOString(),
  };
}

export function saveActiveSetup(
  state: CamSavedSetupsState,
  snapshot: CamSetupSnapshot,
): CamSavedSetupMutationResult {
  const idx = state.setups.findIndex((s) => s.id === state.activeSetupId);
  const current = idx >= 0 ? state.setups[idx] : undefined;
  if (!current) return { ok: false, reason: 'No active setup selected.' };
  if (isBuiltInRecord(current)) {
    return {
      ok: false,
      reason: 'Built-in preset cannot be overwritten — use Save As or Duplicate.',
    };
  }
  const updated = applySnapshotToRecord(current, snapshot);
  const nextSetups = state.setups.map((s, i) => (i === idx ? updated : s));
  return { ok: true, state: { setups: nextSetups, activeSetupId: updated.id }, target: updated };
}

export function saveSetupAs(
  state: CamSavedSetupsState,
  rawName: string,
  snapshot: CamSetupSnapshot,
): CamSavedSetupMutationResult {
  const trimmed = rawName.trim();
  if (!trimmed) return { ok: false, reason: 'Enter a setup name.' };
  const name = dedupeSetupName(trimmed, state.setups);
  const base: CamSetupRecord = {
    id: createSetupId('setup'),
    name,
    setup: safeCloneSetup(snapshot.setup),
    operationIds: [],
  };
  const created = applySnapshotToRecord(base, snapshot);
  const userSetups = state.setups.filter((s) => !isBuiltInRecord(s));
  const nextSetups = withBuiltInPreset([...userSetups, created]);
  return { ok: true, state: { setups: nextSetups, activeSetupId: created.id }, target: created };
}

export function duplicateSetup(
  state: CamSavedSetupsState,
  setupId: string,
): CamSavedSetupMutationResult {
  const source = state.setups.find((s) => s.id === setupId);
  if (!source) return { ok: false, reason: 'Setup not found.' };
  const name = dedupeSetupName(`${source.name} (Copy)`, state.setups);
  const copy: CamSetupRecord = {
    ...safeCloneRecord(source),
    id: createSetupId('setup'),
    name,
    builtIn: false,
    autoPreserved: false,
    updatedAtIso: new Date().toISOString(),
  };
  const userSetups = state.setups.filter((s) => !isBuiltInRecord(s));
  const nextSetups = withBuiltInPreset([...userSetups, copy]);
  return { ok: true, state: { setups: nextSetups, activeSetupId: copy.id }, target: copy };
}

export function renameSetup(
  state: CamSavedSetupsState,
  setupId: string,
  rawName: string,
): CamSavedSetupMutationResult {
  const trimmed = rawName.trim();
  if (!trimmed) return { ok: false, reason: 'Enter a setup name.' };
  const source = state.setups.find((s) => s.id === setupId);
  if (!source) return { ok: false, reason: 'Setup not found.' };
  if (isBuiltInRecord(source)) return { ok: false, reason: 'Built-in presets cannot be renamed.' };
  const name = dedupeSetupName(trimmed, state.setups, setupId);
  const renamed: CamSetupRecord = {
    ...safeCloneRecord(source),
    name,
    updatedAtIso: new Date().toISOString(),
  };
  const nextSetups = state.setups.map((s) => (s.id === setupId ? renamed : s));
  return {
    ok: true,
    state: { setups: nextSetups, activeSetupId: state.activeSetupId },
    target: renamed,
  };
}

export function deleteSetup(
  state: CamSavedSetupsState,
  setupId: string,
): CamSavedSetupMutationResult {
  const target = state.setups.find((s) => s.id === setupId);
  if (!target) return { ok: false, reason: 'Setup not found.' };
  if (isBuiltInRecord(target)) return { ok: false, reason: 'Built-in presets cannot be deleted.' };
  const remaining = state.setups.filter((s) => s.id !== setupId);
  if (remaining.length === 0) return { ok: false, reason: 'Keep at least one setup.' };
  const nextActiveId =
    state.activeSetupId === setupId
      ? (remaining[0]?.id ?? SMW_FIXTURE_PLATE_SETUP_ID)
      : state.activeSetupId;
  return {
    ok: true,
    state: { setups: remaining, activeSetupId: nextActiveId },
    target,
  };
}

export function switchActiveSetup(
  state: CamSavedSetupsState,
  targetSetupId: string,
): CamSavedSetupMutationResult {
  const target = state.setups.find((s) => s.id === targetSetupId);
  if (!target) return { ok: false, reason: 'Setup not found.' };
  return {
    ok: true,
    state: { setups: state.setups, activeSetupId: target.id },
    target: safeCloneRecord(target),
  };
}

/** Informational-only comparison of stock XY against machine travel limits (never an error). */
export function getStockTravelInfo(stock: CamStockBox, machine: CamPostFlavor): CamStockTravelInfo {
  const profile = getMachineProfile(machine);
  const stockX = Math.max(0, stock.max.x - stock.min.x);
  const stockY = Math.max(0, stock.max.y - stock.min.y);
  const travelX = profile.workAreaMm.x;
  const travelY = profile.workAreaMm.y;
  const exceeds = stockX > travelX + 0.05 || stockY > travelY + 0.05;
  return {
    exceeds,
    stockX,
    stockY,
    travelX,
    travelY,
    machineName: profile.name,
  };
}
