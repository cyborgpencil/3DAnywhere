/** Active rollout feature flags (retired flags have been promoted directly into code). */
export type FeatureFlagKey =
  | 'camDirectSend'
  | 'storageDiagnosticsPanel'
  | 'enclosureAdvancedOutputs'
  | 'nonUniformBrepScale'
  | 'preservePrintAssembly'
  | 'printabilityCheck'
  | 'textEmboss'
  | 'parametricDagTopo'
  | 'paramHooks'
  | 'paramRuggedJar'
  | 'featureHostApi'
  | 'renderBackend'
  | 'imperativeCameraOverlays'
  | 'drawMode'
  | 'paramThreadsPlus'
  | 'paramTTrack'
  | 'paramBearingsGears'
  | 'measureMode'
  | 'photoTrace'
  | 'carveraLink'
  | 'carveraWifiBridge'
  | 'renderMode'
  | 'electronicsMode';

export type FeatureFlagMeta = {
  readonly defaultEnabled: boolean;
  /** ISO date (`YYYY-MM-DD`) by which this flag must either graduate to permanent or be deleted. */
  readonly expiresOn: string;
  readonly reason: string;
};

export const FEATURE_FLAG_METADATA: Readonly<Record<FeatureFlagKey, FeatureFlagMeta>> = {
  camDirectSend: {
    defaultEnabled: false,
    expiresOn: '2027-03-31',
    reason: 'Gated until hardware-verified USB/Wi-Fi send against real CNC/laser machines.',
  },
  storageDiagnosticsPanel: {
    defaultEnabled: false,
    expiresOn: '2027-01-31',
    reason: 'Internal storage inspection drawer pending storage warning integration.',
  },
  enclosureAdvancedOutputs: {
    defaultEnabled: false,
    expiresOn: '2027-02-28',
    reason: 'Advanced parametric enclosure DXF/BOM/CAM exports gated during Phase 1 rollout.',
  },
  nonUniformBrepScale: {
    defaultEnabled: false,
    expiresOn: '2027-02-28',
    reason: 'Non-uniform B-Rep scale gated pending solid kernel edge/fillet verification.',
  },
  preservePrintAssembly: {
    defaultEnabled: false,
    expiresOn: '2027-01-31',
    reason: 'Explicit "Preserve assembly layout" PIP export toggle in Files/Settings menus.',
  },
  printabilityCheck: {
    defaultEnabled: false,
    expiresOn: '2027-01-31',
    reason: 'Pre-export 3D Printability Check overlay in Files/Settings export menus and viewport.',
  },
  textEmboss: {
    defaultEnabled: false,
    expiresOn: '2027-01-31',
    reason: '3D Text / Emboss & Deboss tool in Sketch Shapes & Part More.',
  },
  parametricDagTopo: {
    defaultEnabled: true,
    expiresOn: '2027-01-15',
    reason: 'Recently rolled out parametric feature DAG ordering and stable topological naming.',
  },
  paramHooks: {
    defaultEnabled: true,
    expiresOn: '2027-02-28',
    reason: 'Parametric Hook flat-stock generator enabled by default (?flag-paramHooks=0 opt-out).',
  },
  paramRuggedJar: {
    defaultEnabled: true,
    expiresOn: '2027-02-28',
    reason: 'Rugged Jar & Grip Pattern tools enabled by default (?flag-paramRuggedJar=0 opt-out).',
  },
  featureHostApi: {
    defaultEnabled: true,
    expiresOn: '2027-01-31',
    reason: 'P3-B Feature Host API ports in core and feature-owned session hooks.',
  },
  renderBackend: {
    defaultEnabled: true,
    expiresOn: '2027-02-28',
    reason:
      'P3-C render backend abstraction, capability probe, and Figma-style WebGL2 mid-session fallback.',
  },
  imperativeCameraOverlays: {
    defaultEnabled: true,
    expiresOn: '2027-02-28',
    reason: 'P3-A imperative per-frame camera and HTML/SVG overlay projection outside React.',
  },
  drawMode: {
    defaultEnabled: true,
    expiresOn: '2027-03-31',
    reason: 'Unified Draw Mode (Sketch + SVG) enabled by default (?flag-drawMode=0 opt-out).',
  },
  paramThreadsPlus: {
    defaultEnabled: true,
    expiresOn: '2027-03-31',
    reason:
      'ISO M200, UNC/UNF, Tr, ACME, Custom & multi-start helical threads enabled by default (?flag-paramThreadsPlus=0 opt-out).',
  },
  paramTTrack: {
    defaultEnabled: true,
    expiresOn: '2027-03-31',
    reason:
      'Woodworking T-Track and T-Track Insert generators enabled by default (?flag-paramTTrack=0 opt-out).',
  },
  paramBearingsGears: {
    defaultEnabled: true,
    expiresOn: '2027-03-31',
    reason:
      'Parametric Bearings and Gears generators enabled by default (?flag-paramBearingsGears=0 opt-out).',
  },
  measureMode: {
    defaultEnabled: true,
    expiresOn: '2027-03-31',
    reason: 'Measure Mode Phase 1 & 2 enabled by default (?flag-measureMode=0 opt-out).',
  },
  carveraLink: {
    defaultEnabled: false,
    expiresOn: '2027-03-31',
    reason:
      'Carvera Air Controller live link (real Web Serial or mock transport, status polling DRO, diagnose, M119, Hold/STOP); read-only until camDirectSend is verified on hardware.',
  },
  photoTrace: {
    defaultEnabled: true,
    expiresOn: '2027-03-31',
    reason:
      'Draw Mode 2D Photo Trace (Phase 1 + Phase 2 AI outlining & curve fitting) enabled by default (?flag-photoTrace=0 opt-out).',
  },
  carveraWifiBridge: {
    defaultEnabled: false,
    expiresOn: '2027-03-31',
    reason:
      'Carvera Air Controller Phase 4 Wi-Fi LAN bridge (WebSocket relay to TCP 2222, UDP 3333 discovery, 10 s keepalive); OFF by default until hardware-verified.',
  },
  renderMode: {
    defaultEnabled: true,
    expiresOn: '2027-03-31',
    reason:
      'Top-level non-destructive Render Mode (Alt+0) enabled by default (?flag-renderMode=0 opt-out).',
  },
  electronicsMode: {
    defaultEnabled: true,
    expiresOn: '2027-06-30',
    reason:
      'Electronics Mode (Schematic, ERC, 2D PCB, Sketch-to-PCB, IPC-2152/2221 calculator) enabled by default (?flag-electronicsMode=0 opt-out).',
  },
};

export const DEFAULT_FEATURE_FLAGS: Readonly<Record<FeatureFlagKey, boolean>> = {
  camDirectSend: FEATURE_FLAG_METADATA.camDirectSend.defaultEnabled,
  storageDiagnosticsPanel: FEATURE_FLAG_METADATA.storageDiagnosticsPanel.defaultEnabled,
  enclosureAdvancedOutputs: FEATURE_FLAG_METADATA.enclosureAdvancedOutputs.defaultEnabled,
  nonUniformBrepScale: FEATURE_FLAG_METADATA.nonUniformBrepScale.defaultEnabled,
  preservePrintAssembly: FEATURE_FLAG_METADATA.preservePrintAssembly.defaultEnabled,
  printabilityCheck: FEATURE_FLAG_METADATA.printabilityCheck.defaultEnabled,
  textEmboss: FEATURE_FLAG_METADATA.textEmboss.defaultEnabled,
  parametricDagTopo: FEATURE_FLAG_METADATA.parametricDagTopo.defaultEnabled,
  paramHooks: FEATURE_FLAG_METADATA.paramHooks.defaultEnabled,
  paramRuggedJar: FEATURE_FLAG_METADATA.paramRuggedJar.defaultEnabled,
  featureHostApi: FEATURE_FLAG_METADATA.featureHostApi.defaultEnabled,
  renderBackend: FEATURE_FLAG_METADATA.renderBackend.defaultEnabled,
  imperativeCameraOverlays: FEATURE_FLAG_METADATA.imperativeCameraOverlays.defaultEnabled,
  drawMode: FEATURE_FLAG_METADATA.drawMode.defaultEnabled,
  paramThreadsPlus: FEATURE_FLAG_METADATA.paramThreadsPlus.defaultEnabled,
  paramTTrack: FEATURE_FLAG_METADATA.paramTTrack.defaultEnabled,
  paramBearingsGears: FEATURE_FLAG_METADATA.paramBearingsGears.defaultEnabled,
  measureMode: FEATURE_FLAG_METADATA.measureMode.defaultEnabled,
  photoTrace: FEATURE_FLAG_METADATA.photoTrace.defaultEnabled,
  carveraLink: FEATURE_FLAG_METADATA.carveraLink.defaultEnabled,
  carveraWifiBridge: FEATURE_FLAG_METADATA.carveraWifiBridge.defaultEnabled,
  renderMode: FEATURE_FLAG_METADATA.renderMode.defaultEnabled,
  electronicsMode: FEATURE_FLAG_METADATA.electronicsMode.defaultEnabled,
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
  return getFeatureFlagSnapshot()[key];
}

export function setFeatureFlagOverride(key: FeatureFlagKey, enabled: boolean): void {
  overrides.set(key, enabled);
}

export function resetFeatureFlags(): void {
  overrides.clear();
  frozenSnapshot = null;
}
