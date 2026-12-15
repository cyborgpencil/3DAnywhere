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
  | 'textEmboss';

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
};

const overrides = new Map<FeatureFlagKey, boolean>();

function readUrlFlag(key: FeatureFlagKey): boolean | null {
  try {
    if (typeof window === 'undefined' || typeof window.location.search !== 'string') return null;
    const raw = new URLSearchParams(window.location.search).get(`flag-${key}`);
    if (raw === '1' || raw === 'true') return true;
    if (raw === '0' || raw === 'false') return false;
    return null;
  } catch {
    return null;
  }
}

function readStoredFlag(key: FeatureFlagKey): boolean | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(`3da.flags.${key}`);
    if (raw === '1' || raw === 'true') return true;
    if (raw === '0' || raw === 'false') return false;
    return null;
  } catch {
    return null;
  }
}

/** True when `key` is enabled via test override, `?flag-<key>=0|1`, localStorage, or default. */
export function isFeatureEnabled(key: FeatureFlagKey): boolean {
  const override = overrides.get(key);
  if (override !== undefined) return override;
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
}
