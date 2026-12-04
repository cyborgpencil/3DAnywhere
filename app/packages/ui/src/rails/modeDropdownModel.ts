/** Mode drop-down data and pure helpers (design/mode-dropdown). */
export type ModeId = 'sketch' | 'part' | 'mesh';

export type ModeOption = {
  readonly id: ModeId;
  readonly label: string;
  readonly shortcut: string;
  readonly digit: string;
  readonly disabledReason?: string | undefined;
};

/** Guess (design/mode-dropdown): Mesh stays listed but disabled until Mesh Mode is built. */
export const MESH_COMING_SOON = 'Mesh mode: coming soon (needs mesh selection first)';

export const MODE_OPTIONS: readonly ModeOption[] = [
  { id: 'sketch', label: 'Sketch', shortcut: 'Alt+1', digit: 'Digit1' },
  { id: 'part', label: 'Part', shortcut: 'Alt+2', digit: 'Digit2' },
  {
    id: 'mesh',
    label: 'Mesh',
    shortcut: 'Alt+3',
    digit: 'Digit3',
    disabledReason: MESH_COMING_SOON,
  },
];

/** Next enabled option index from `from` in direction `step` (wraps; skips disabled items). */
export function nextEnabledIndex(
  options: readonly ModeOption[],
  from: number,
  step: 1 | -1,
): number {
  const n = options.length;
  for (let i = 1; i <= n; i += 1) {
    const idx = (((from + step * i) % n) + n) % n;
    if (!options[idx]?.disabledReason) return idx;
  }
  return from;
}

type ShortcutSample = {
  readonly code: string;
  readonly altKey: boolean;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly shiftKey: boolean;
};

/** Alt+1 / Alt+2 / Alt+3 map to a mode (disabled modes return null). */
export function modeForShortcut(
  sample: ShortcutSample,
  options: readonly ModeOption[] = MODE_OPTIONS,
): ModeId | null {
  if (!sample.altKey || sample.ctrlKey || sample.metaKey || sample.shiftKey) return null;
  const hit = options.find((o) => o.digit === sample.code);
  if (!hit || hit.disabledReason) return null;
  return hit.id;
}

export function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.isContentEditable ||
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement
  );
}
