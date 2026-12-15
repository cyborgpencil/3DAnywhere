import type { NodeId } from './ids';
import type { CameraState, Vec3 } from './types';
import { isModeId, type ModeId } from '../tools/modes';

/**
 * The workspace section of a project file (schema 2, `ARCHITECTURE.md` §14): the screen state that
 * comes back when the project is reopened. It is never part of the document or undo history, and a
 * damaged or unknown field is dropped on open rather than refusing the project.
 */
export const WORKSPACE_VERSION = 1;
export const MAX_WORKSPACE_BYTES = 256 * 1024;
export const MAX_WORKSPACE_STRING = 200;

export type WorkspaceMode = ModeId;

/** Scalar values a tool panel or sketch tool field can hold. */
export type WorkspaceValue = number | string | boolean | null;

/** JSON-safe draft of an open tool panel (numbers, strings, booleans, nulls, arrays, objects). */
export type WorkspaceJson =
  WorkspaceValue | readonly WorkspaceJson[] | { readonly [key: string]: WorkspaceJson };

/** The active sketch tool and the field values the user locked (typed) in its popup. */
export type WorkspaceSketchTool = {
  readonly id: string;
  readonly lockedParams: Readonly<Record<string, number | string | boolean>>;
};

/** An open Part or artwork tool panel, with its draft when the tool can restore one. */
export type WorkspaceToolPanel = {
  readonly tool: string;
  readonly draft: WorkspaceJson;
  readonly editingFeatureId: NodeId | null;
};

export type WorkspacePanels = {
  readonly outliner: boolean;
  readonly outlinerDocked: boolean;
  readonly features: boolean;
};

export type WorkspaceSelection = {
  /** Selection bar level (`body`, `face`, `edge`, `vertex`, `auto`). */
  readonly level: string;
  readonly xray: boolean;
  /** Selected bodies by the feature that made them (kernel handles change on every launch). */
  readonly bodyFeatureIds: readonly NodeId[];
  readonly sketchEntityIds: readonly NodeId[];
  readonly outlinerNodeId: NodeId | null;
};

export type NavigationPresetId = 'default' | 'blender';

export type WorkspaceNavigation = {
  readonly preset: NavigationPresetId;
  readonly emulateThreeButtonMouse: boolean;
  readonly zoomToCursor: boolean;
};

export const DEFAULT_WORKSPACE_NAVIGATION: WorkspaceNavigation = {
  preset: 'default',
  emulateThreeButtonMouse: false,
  zoomToCursor: true,
};

/** A saved 2-point Measure (Part mode): two world points in mm, numbered `M<n>`. */
export type WorkspaceMeasurement = {
  readonly id: string;
  readonly n: number;
  readonly a: Vec3;
  readonly b: Vec3;
  readonly visible: boolean;
};

/** Most saved measurements kept; the rest are dropped when a workspace is read. */
export const MAX_WORKSPACE_MEASUREMENTS = 200;

/** Last-used Bridge dimensions remembered in workspace storage only (omitted from `.3da`). */
export type WorkspaceBridgePrefs = {
  readonly rectWidthMm: number;
  readonly rectThicknessMm: number;
  readonly roundDiameterMm: number;
};

export const DEFAULT_WORKSPACE_BRIDGE_PREFS: WorkspaceBridgePrefs = {
  rectWidthMm: 10,
  rectThicknessMm: 6,
  roundDiameterMm: 8,
};

export type ProjectWorkspace = {
  readonly version: number;
  readonly mode: WorkspaceMode;
  readonly sketchTool: WorkspaceSketchTool | null;
  readonly toolPanel: WorkspaceToolPanel | null;
  readonly panels: WorkspacePanels;
  readonly camera: CameraState | null;
  /** View cube face the view is locked to, per the active tab (null = not locked). */
  readonly viewLock: string | null;
  readonly selection: WorkspaceSelection;
  /** Other-mode objects whose Outliner eye the user turned on (drawn ghosted). */
  readonly ghostedIds: readonly NodeId[];
  /** Optional per-mode screen/tool state persisted cleanly across mode switches. */
  readonly modeStates?: Readonly<Record<string, WorkspaceJson>> | undefined;
  /** Saved 2-point measurements (screen state only; left out of exported `.3da` files). */
  readonly measurements?: readonly WorkspaceMeasurement[] | undefined;
  /** Navigation preset & mouse/touch options (`spb2-13`). */
  readonly navigation?: WorkspaceNavigation | undefined;
  /** Last-used Bridge tool dimensions (screen state only; left out of exported `.3da` files). */
  readonly bridgePrefs?: WorkspaceBridgePrefs | undefined;
};

/** The workspace as written into a `.3da` file: session-only fields are left out. */
export function withoutSessionOnlyFields(workspace: ProjectWorkspace): ProjectWorkspace {
  if (workspace.measurements === undefined && workspace.bridgePrefs === undefined) return workspace;
  const copy: { -readonly [K in keyof ProjectWorkspace]: ProjectWorkspace[K] } = { ...workspace };
  delete copy.measurements;
  delete copy.bridgePrefs;
  return copy;
}

export function createDefaultWorkspace(mode: WorkspaceMode = 'sketch'): ProjectWorkspace {
  return {
    version: WORKSPACE_VERSION,
    mode,
    sketchTool: null,
    toolPanel: null,
    panels: { outliner: false, outlinerDocked: true, features: false },
    camera: null,
    viewLock: null,
    selection: {
      level: 'body',
      xray: false,
      bodyFeatureIds: [],
      sketchEntityIds: [],
      outlinerNodeId: null,
    },
    ghostedIds: [],
  };
}

type Raw = Record<string, unknown>;

function isRecord(value: unknown): value is Raw {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function stringOr(value: unknown, fallback: string): string {
  return typeof value === 'string' && value.length > 0 && value.length <= MAX_WORKSPACE_STRING
    ? value
    : fallback;
}

function idList(value: unknown): NodeId[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter(
      (id): id is string =>
        typeof id === 'string' && id.length > 0 && id.length <= MAX_WORKSPACE_STRING,
    )
    .slice(0, 500);
}

function vec3(value: unknown): Vec3 | null {
  if (!isRecord(value)) return null;
  const { x, y, z } = value;
  return isFiniteNumber(x) && isFiniteNumber(y) && isFiniteNumber(z) ? { x, y, z } : null;
}

function parseCamera(value: unknown): CameraState | null {
  if (!isRecord(value)) return null;
  const position = vec3(value.position);
  const target = vec3(value.target);
  const up = vec3(value.up);
  const projection = value.projection;
  const zoom = value.zoom;
  if (!position || !target || !up || !isFiniteNumber(zoom) || zoom <= 0) return null;
  if (projection !== 'orthographic' && projection !== 'perspective') return null;
  return { position, target, up, projection, zoom };
}

const MAX_JSON_DEPTH = 8;
const BLOCKED_KEYS: ReadonlySet<string> = new Set(['__proto__', 'constructor', 'prototype']);

/**
 * A plain JSON copy of any value: finite numbers, strings, booleans, nulls, arrays (at most 1,000
 * items) and objects, nested at most 8 deep. Functions, undefined fields, non-finite numbers and
 * prototype keys are dropped, so the result is safe to store and to read back.
 */
export function toWorkspaceJson(value: unknown, depth = 0): WorkspaceJson {
  if (value === null || typeof value === 'boolean') return value;
  if (typeof value === 'string') {
    return value.length > MAX_WORKSPACE_STRING ? value.slice(0, MAX_WORKSPACE_STRING) : value;
  }
  if (isFiniteNumber(value)) return value;
  if (depth >= MAX_JSON_DEPTH) return null;
  if (Array.isArray(value)) {
    return value.slice(0, 1000).map((item: unknown) => toWorkspaceJson(item, depth + 1));
  }
  if (isRecord(value)) {
    const out: Record<string, WorkspaceJson> = {};
    for (const [key, item] of Object.entries(value)) {
      if (item === undefined || BLOCKED_KEYS.has(key) || key.length > MAX_WORKSPACE_STRING)
        continue;
      out[key] = toWorkspaceJson(item, depth + 1);
    }
    return out;
  }
  return null;
}

function parseSketchTool(value: unknown): WorkspaceSketchTool | null {
  if (
    !isRecord(value) ||
    typeof value.id !== 'string' ||
    value.id.length === 0 ||
    value.id.length > MAX_WORKSPACE_STRING
  ) {
    return null;
  }
  const lockedParams: Record<string, number | string | boolean> = {};
  if (isRecord(value.lockedParams)) {
    for (const [key, item] of Object.entries(value.lockedParams)) {
      if (BLOCKED_KEYS.has(key) || key.length > MAX_WORKSPACE_STRING) continue;
      if (isFiniteNumber(item) || typeof item === 'boolean') {
        lockedParams[key] = item;
      } else if (typeof item === 'string') {
        lockedParams[key] = item.slice(0, MAX_WORKSPACE_STRING);
      }
    }
  }
  return { id: value.id, lockedParams };
}

function parseToolPanel(value: unknown): WorkspaceToolPanel | null {
  if (
    !isRecord(value) ||
    typeof value.tool !== 'string' ||
    value.tool.length === 0 ||
    value.tool.length > MAX_WORKSPACE_STRING
  ) {
    return null;
  }
  const editing = value.editingFeatureId;
  return {
    tool: value.tool,
    draft: toWorkspaceJson(value.draft),
    editingFeatureId:
      typeof editing === 'string' && editing.length > 0 && editing.length <= MAX_WORKSPACE_STRING
        ? editing
        : null,
  };
}

function parsePanels(value: unknown, fallback: WorkspacePanels): WorkspacePanels {
  if (!isRecord(value)) return fallback;
  return {
    outliner: value.outliner === true,
    outlinerDocked: value.outlinerDocked !== false,
    features: value.features === true,
  };
}

function parseSelection(value: unknown, fallback: WorkspaceSelection): WorkspaceSelection {
  if (!isRecord(value)) return fallback;
  const node = value.outlinerNodeId;
  return {
    level: stringOr(value.level, fallback.level),
    xray: value.xray === true,
    bodyFeatureIds: idList(value.bodyFeatureIds),
    sketchEntityIds: idList(value.sketchEntityIds),
    outlinerNodeId:
      typeof node === 'string' && node.length > 0 && node.length <= MAX_WORKSPACE_STRING
        ? node
        : null,
  };
}

function parseModeStates(value: unknown): Readonly<Record<string, WorkspaceJson>> | undefined {
  if (!isRecord(value)) return undefined;
  const out: Record<string, WorkspaceJson> = {};
  let count = 0;
  for (const [key, item] of Object.entries(value)) {
    if (BLOCKED_KEYS.has(key) || !isModeId(key) || item === undefined) continue;
    out[key] = toWorkspaceJson(item);
    count += 1;
  }
  return count > 0 ? out : undefined;
}

function parseMeasurements(value: unknown): readonly WorkspaceMeasurement[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const out: WorkspaceMeasurement[] = [];
  const seen = new Set<string>();
  for (const item of value as unknown[]) {
    if (out.length >= MAX_WORKSPACE_MEASUREMENTS) break;
    if (!isRecord(item)) continue;
    const { id, n, visible } = item;
    const a = vec3(item.a);
    const b = vec3(item.b);
    if (typeof id !== 'string' || id.length === 0 || id.length > MAX_WORKSPACE_STRING) continue;
    if (seen.has(id) || !a || !b) continue;
    if (typeof n !== 'number' || !Number.isInteger(n) || n < 1 || n > 1_000_000) continue;
    seen.add(id);
    out.push({ id, n, a, b, visible: visible !== false });
  }
  return out.length > 0 ? out : undefined;
}

function parseNavigation(value: unknown): WorkspaceNavigation | undefined {
  if (!isRecord(value)) return undefined;
  const preset: NavigationPresetId = value.preset === 'blender' ? 'blender' : 'default';
  return {
    preset,
    emulateThreeButtonMouse: value.emulateThreeButtonMouse === true,
    zoomToCursor: value.zoomToCursor !== false,
  };
}

function parseBridgePrefs(value: unknown): WorkspaceBridgePrefs | undefined {
  if (!isRecord(value)) return undefined;
  const w = value.rectWidthMm;
  const t = value.rectThicknessMm;
  const d = value.roundDiameterMm;
  const ok = (n: unknown): n is number => isFiniteNumber(n) && n > 0 && n <= 10_000;
  return {
    rectWidthMm: ok(w) ? w : DEFAULT_WORKSPACE_BRIDGE_PREFS.rectWidthMm,
    rectThicknessMm: ok(t) ? t : DEFAULT_WORKSPACE_BRIDGE_PREFS.rectThicknessMm,
    roundDiameterMm: ok(d) ? d : DEFAULT_WORKSPACE_BRIDGE_PREFS.roundDiameterMm,
  };
}

/**
 * Reads a stored or imported workspace section. Unknown or damaged fields fall back to defaults,
 * so a bad workspace never blocks opening the model. Returns null when there is no section.
 */
export function parseWorkspace(raw: unknown): ProjectWorkspace | null {
  if (!isRecord(raw)) return null;
  const base = createDefaultWorkspace(isModeId(raw.mode) ? raw.mode : 'sketch');
  const lock = raw.viewLock;
  const modeStates = parseModeStates(raw.modeStates);
  const measurements = parseMeasurements(raw.measurements);
  const navigation = parseNavigation(raw.navigation);
  const bridgePrefs = parseBridgePrefs(raw.bridgePrefs);
  const archiveWorkspace: ProjectWorkspace = {
    ...base,
    sketchTool: parseSketchTool(raw.sketchTool),
    toolPanel: parseToolPanel(raw.toolPanel),
    panels: parsePanels(raw.panels, base.panels),
    camera: parseCamera(raw.camera),
    viewLock:
      typeof lock === 'string' && lock.length > 0 && lock.length <= MAX_WORKSPACE_STRING
        ? lock
        : null,
    selection: parseSelection(raw.selection, base.selection),
    ghostedIds: idList(raw.ghostedIds),
    ...(modeStates ? { modeStates } : {}),
    ...(measurements ? { measurements } : {}),
    ...(navigation ? { navigation } : {}),
    ...(bridgePrefs ? { bridgePrefs } : {}),
  };
  return archiveWorkspace;
}

/** Maps legacy `'sketch'` and `'svg'` workspace modes onto `'draw'` when unified Draw Mode is enabled. */
export function normalizeWorkspaceModeForDraw(
  mode: WorkspaceMode,
  drawModeEnabled: boolean,
): WorkspaceMode {
  if (!drawModeEnabled) return mode;
  return mode === 'sketch' || mode === 'svg' ? 'draw' : mode;
}

/** Normalizes workspace mode and migrates legacy `'sketch'`/`'svg'` modeStates into `'draw'` under Draw Mode. */
export function normalizeWorkspaceForDraw(
  workspace: ProjectWorkspace,
  drawModeEnabled: boolean,
): ProjectWorkspace {
  if (!drawModeEnabled) return workspace;
  const nextMode = normalizeWorkspaceModeForDraw(workspace.mode, true);
  const prevStates = workspace.modeStates;
  if (!prevStates || (prevStates.sketch === undefined && prevStates.svg === undefined)) {
    return nextMode === workspace.mode ? workspace : { ...workspace, mode: nextMode };
  }
  const mergedDrawState: Record<string, WorkspaceJson> = {};
  const addMerged = (entry: WorkspaceJson | undefined): void => {
    if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
      Object.assign(mergedDrawState, entry);
    }
  };
  addMerged(prevStates.svg);
  addMerged(prevStates.sketch);
  addMerged(prevStates.draw);
  const nextModeStates: Record<string, WorkspaceJson> = {};
  for (const [key, val] of Object.entries(prevStates)) {
    if (key !== 'sketch' && key !== 'svg' && key !== 'draw') {
      nextModeStates[key] = val;
    }
  }
  nextModeStates.draw =
    Object.keys(mergedDrawState).length > 0
      ? mergedDrawState
      : (prevStates.draw ?? prevStates.sketch ?? prevStates.svg ?? {});
  return {
    ...workspace,
    mode: nextMode,
    modeStates: nextModeStates,
  };
}
