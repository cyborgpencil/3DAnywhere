/** Feature flags gating incremental rollouts cleanly. */
export type FeatureFlagKey =
  | 'partSketchInputs'
  | 'navigationPresets'
  | 'materialsMode'
  | 'bridgeTool'
  | 'bridgeSupport'
  | 'retainedIndexedRenderer'
  | 'displaySceneCursor'
  | 'camV1'
  | 'camV2'
  | 'camV3'
  | 'cam4Axis'
  | 'camLaser'
  | 'camV4Connect'
  | 'camDirectSend'
  | 'camSimWorker'
  | 'camFlowline'
  | 'svgMode'
  | 'scanMode'
  | 'meshMode'
  | 'motionMode'
  | 'projectScreen'
  | 'storageDiagnosticsPanel'
  | 'paramAddon'
  | 'enclosureAdvancedOutputs'
  | 'nonUniformBrepScale'
  | 'sketch3d'
  | 'camThreadMill'
  | 'solverWorker'
  | 'frameScheduler'
  | 'adaptiveDpr'
  | 'bvhWorker'
  | 'preservePrintAssembly'
  | 'printabilityCheck'
  | 'textEmboss'
  | 'memoryFlagGuards'
  | 'crashContainment'
  | 'kernelSupervisor'
  | 'parametricDagTopo';

export const DEFAULT_FEATURE_FLAGS: Readonly<Record<FeatureFlagKey, boolean>> = {
  partSketchInputs: true,
  navigationPresets: true,
  materialsMode: true,
  bridgeTool: true,
  bridgeSupport: true,
  retainedIndexedRenderer: true,
  displaySceneCursor: true,
  camV1: true,
  camV2: true,
  camV3: true,
  cam4Axis: true,
  camLaser: true,
  camV4Connect: true,
  camDirectSend: false,
  camSimWorker: true,
  camFlowline: true,
  svgMode: true,
  scanMode: true,
  meshMode: true,
  motionMode: true,
  projectScreen: true,
  storageDiagnosticsPanel: false,
  paramAddon: true,
  enclosureAdvancedOutputs: false,
  nonUniformBrepScale: false,
  sketch3d: true,
  camThreadMill: true,
  solverWorker: true,
  frameScheduler: true,
  /** P1-B: lower DPR during orbit/drag/gizmo interaction, restore at rest, skip draws while hidden. */
  adaptiveDpr: true,
  /** P1-C: build solid pick BVH asynchronously in a Web Worker with bbox fallback until ready. */
  bvhWorker: true,
  /** Show explicit "Preserve assembly layout" PIP export toggle in Files/Settings menus. */
  preservePrintAssembly: false,
  /** Show pre-export 3D Printability Check overlay in Files/Settings export menus and viewport. */
  printabilityCheck: false,
  /** Show 3D Text / Emboss & Deboss tool in Sketch Shapes & Part More. */
  textEmboss: false,
  /** P1-F: default 200-entry + patch-size undo cap and frozen start-up feature-flag snapshot. */
  /** P1-F: default 200-entry + patch-size undo cap and frozen start-up feature-flag snapshot. */
  memoryFlagGuards: true,
  /** P1-D: React error boundaries per workspace/panel group + local IndexedDB crash log. */
  crashContainment: true,
  /** P2-A: respawn OCCT worker on crash/timeout with document replay and heap-threshold recycle. */
  kernelSupervisor: true,
  /** Q-218 Option C: parametric feature DAG dependency ordering, stable topological naming, and DAG-scoped caching. */
  parametricDagTopo: false,
};

const overrides = new Map<FeatureFlagKey, boolean>();
let frozenSnapshot: Readonly<Record<FeatureFlagKey, boolean>> | null = null;

function parseFlagValue(raw: string | null): boolean | null {
  if (raw === '1' || raw === 'true') return true;
  if (raw === '0' || raw === 'false') return false;
  return null;
}

function readUrlParamsOnce(): URLSearchParams | null {
  try {
    if (typeof window === 'undefined' || typeof window.location.search !== 'string') return null;
    return new URLSearchParams(window.location.search);
  } catch {
    return null;
  }
}

function readStoredFlag(key: FeatureFlagKey): boolean | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return parseFlagValue(localStorage.getItem(`3da.flags.${key}`));
  } catch {
    return null;
  }
}

function readUrlFlag(key: FeatureFlagKey): boolean | null {
  return parseFlagValue(readUrlParamsOnce()?.get(`flag-${key}`) ?? null);
}

function readFeatureFlagSnapshot(): Readonly<Record<FeatureFlagKey, boolean>> {
  const params = readUrlParamsOnce();
  const draft = {} as Record<FeatureFlagKey, boolean>;
  for (const key of Object.keys(DEFAULT_FEATURE_FLAGS) as FeatureFlagKey[]) {
    const fromUrl = parseFlagValue(params?.get(`flag-${key}`) ?? null);
    if (fromUrl !== null) {
      draft[key] = fromUrl;
      continue;
    }
    const fromStorage = readStoredFlag(key);
    draft[key] = fromStorage ?? DEFAULT_FEATURE_FLAGS[key];
  }
  return Object.freeze(draft);
}

/** Returns the start-up frozen feature-flag snapshot (reads URL & localStorage once). */
export function getFeatureFlagSnapshot(): Readonly<Record<FeatureFlagKey, boolean>> {
  frozenSnapshot ??= readFeatureFlagSnapshot();
  return frozenSnapshot;
}

/** Recomputes the frozen feature-flag snapshot (for tests that alter URL/localStorage state). */
export function refreshFeatureFlagSnapshot(): Readonly<Record<FeatureFlagKey, boolean>> {
  frozenSnapshot = readFeatureFlagSnapshot();
  return frozenSnapshot;
}

/** True when `key` is enabled via test override, `?flag-<key>=0|1`, localStorage, or default. */
export function isFeatureEnabled(key: FeatureFlagKey): boolean {
  const override = overrides.get(key);
  if (override !== undefined) return override;
  const snap = getFeatureFlagSnapshot();
  const guardsActive = overrides.get('memoryFlagGuards') ?? snap.memoryFlagGuards;
  if (guardsActive) {
    return snap[key];
  }
  const fromUrl = readUrlFlag(key);
  if (fromUrl !== null) return fromUrl;
  const fromStorage = readStoredFlag(key);
  if (fromStorage !== null) return fromStorage;
  return DEFAULT_FEATURE_FLAGS[key];
}

export function setFeatureFlagOverride(key: FeatureFlagKey, enabled: boolean): void {
  overrides.set(key, enabled);
}

export function resetFeatureFlags(): void {
  overrides.clear();
  frozenSnapshot = null;
}
