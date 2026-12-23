import type { WorkspaceJson } from '../document/workspace';
import type { AppActionId } from './events';

/** Canonical top-level app mode identifiers (Chunk 0 shared mode framework). */
export const MODE_IDS = [
  'sketch',
  'draw',
  'part',
  'materials',
  'mesh',
  'svg',
  'scan',
  'cam',
  'motion',
  'measure',
  'render',
  'electronics',
] as const;

export type ModeId = (typeof MODE_IDS)[number];

/** Document or scene object families owned / ghosted by modes. */
export type ModeObjectKind =
  'sketch' | 'body' | 'mesh' | 'svg' | 'scan' | 'cam' | 'motion' | 'electronics';

/** Option entry rendered by the Mode dropdown UI. */
export type ModeOptionDescriptor = {
  readonly id: ModeId;
  readonly label: string;
  readonly shortLabel?: string | undefined;
  readonly shortcut: string;
  readonly digit: string;
  readonly disabledReason?: string | undefined;
};

/** Command catalog entry contributed by a mode manifest. */
export type ModeCommandContribution = {
  readonly id: string;
  readonly label: string;
  readonly shortcut?: string | undefined;
};

/** Keyboard binding contributed by a mode manifest. */
export type ModeKeyContribution = {
  readonly key: string;
  readonly action: AppActionId;
  readonly ctrlOrMeta?: boolean | undefined;
  readonly shift?: boolean | undefined;
  readonly alt?: boolean | undefined;
};

/** Left-rail tool metadata contributed by a mode manifest. */
export type ModeRailToolDescriptor = {
  readonly id: string;
  readonly label: string;
  readonly icon: string;
  readonly order: number;
  readonly shortcut?: string | undefined;
  readonly disabledReason?: string | undefined;
};

/** Declarative mode registration consumed by the app registry, dropdown, rails and outliner. */
export type ModeManifest = {
  readonly id: ModeId;
  readonly label: string;
  readonly shortLabel?: string | undefined;
  readonly shortcut: string;
  readonly digit: string;
  readonly order: number;
  readonly enabled: boolean;
  readonly ownObjectTypes: readonly ModeObjectKind[];
  readonly ghostableObjectTypes: readonly ModeObjectKind[];
  readonly commands: readonly ModeCommandContribution[];
  readonly keys: readonly ModeKeyContribution[];
  readonly panelTools?: readonly string[] | undefined;
  readonly railTools?: readonly ModeRailToolDescriptor[] | undefined;
};

/** Active tool/panel session managed by ModeSessionHost across mode switches. */
export type ModeSessionSlot = {
  readonly id: string;
  readonly modeId: ModeId;
  readonly isActive: () => boolean;
  readonly cancel: () => void;
  readonly captureState?: (() => WorkspaceJson) | undefined;
  readonly restoreState?: ((state: WorkspaceJson) => void) | undefined;
};

/** Lazily loaded runtime module for one registered mode. */
export type ModeModule<TRuntime = unknown> = {
  readonly id: ModeId;
  readonly manifest: ModeManifest;
  readonly createRuntime?: (() => TRuntime) | undefined;
};

const MODE_ID_SET: ReadonlySet<string> = new Set<string>(MODE_IDS);

/** True when `value` is a valid registered `ModeId`. */
export function isModeId(value: unknown): value is ModeId {
  return typeof value === 'string' && MODE_ID_SET.has(value);
}

/** Converts an enabled `ModeManifest` into its `ModeOptionDescriptor` dropdown item. */
export function toModeOption(manifest: ModeManifest): ModeOptionDescriptor {
  return {
    id: manifest.id,
    label: manifest.label,
    ...(manifest.shortLabel ? { shortLabel: manifest.shortLabel } : {}),
    shortcut: manifest.shortcut,
    digit: manifest.digit,
  };
}
