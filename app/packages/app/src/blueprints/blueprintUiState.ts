import type { DocumentBlueprintView } from '@3da/core';

/** Ephemeral Blueprints UI state (never part of the document, undo history, or autosave). */
export type BlueprintUiState = {
  /** The white Blueprints sheet replaces the Part viewport while true. */
  readonly open: boolean;
  readonly activeBlueprintId: string | null;
  readonly selectedBoxId: string | null;
  /** Shows the small "3 models at most" notice. */
  readonly capNotice: boolean;
  /** Live (not yet saved) per-box views while orbiting the main ViewCube. */
  readonly liveViews: Readonly<Record<string, DocumentBlueprintView>>;
};

const INITIAL: BlueprintUiState = {
  open: false,
  activeBlueprintId: null,
  selectedBoxId: null,
  capNotice: false,
  liveViews: {},
};

let state: BlueprintUiState = INITIAL;
const listeners = new Set<() => void>();

function emit(): void {
  listeners.forEach((listener) => {
    listener();
  });
}

export function getBlueprintUiState(): BlueprintUiState {
  return state;
}

export function subscribeBlueprintUi(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Merges a partial update and notifies subscribers (no-op when nothing changed). */
export function patchBlueprintUi(patch: Partial<BlueprintUiState>): void {
  const next = { ...state, ...patch };
  const same = (Object.keys(next) as (keyof BlueprintUiState)[]).every((k) => next[k] === state[k]);
  if (same) return;
  state = next;
  emit();
}

/** Stores the live view of one box (used by the sheet to redraw while the camera moves). */
export function setBlueprintLiveView(boxId: string, view: DocumentBlueprintView): void {
  patchBlueprintUi({ liveViews: { ...state.liveViews, [boxId]: view } });
}

/** Drops live views that no longer belong to any given box id. */
export function pruneBlueprintLiveViews(keepBoxIds: ReadonlySet<string>): void {
  const entries = Object.entries(state.liveViews);
  if (entries.every(([id]) => keepBoxIds.has(id))) return;
  patchBlueprintUi({ liveViews: Object.fromEntries(entries.filter(([id]) => keepBoxIds.has(id))) });
}

/** Resets to the closed state (tests and project switches). */
export function resetBlueprintUi(): void {
  state = INITIAL;
  emit();
}
