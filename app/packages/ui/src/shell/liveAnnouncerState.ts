import type { ModeId } from '@3da/core';
import type { ToastMessage } from '../rails';

const MODE_DISPLAY_LABELS: Readonly<Record<ModeId, string>> = {
  sketch: 'Sketch',
  draw: 'Draw',
  part: 'Part',
  mesh: 'Mesh',
  materials: 'Materials',
  svg: 'SVG',
  scan: 'Scan',
  cam: 'CAM',
  motion: 'Motion',
  measure: 'Measure',
  render: 'Render',
  electronics: 'Electronics',
};

/** Maps a workspace mode id to its human-readable screen-reader label. */
export function modeDisplayLabel(uiMode: ModeId): string {
  return MODE_DISPLAY_LABELS[uiMode];
}

export type LiveAnnouncerStateSnapshot = {
  readonly modeLabel: string;
  readonly selectionCount: number;
  readonly toastText: string | null;
};

/** Computes polite/assertive screen-reader announcements from workspace transitions and tool results. */
export function computeLiveAnnouncement(
  prev: LiveAnnouncerStateSnapshot | null,
  next: LiveAnnouncerStateSnapshot & { readonly toastTone: ToastMessage['tone'] | null },
): { readonly polite: string | null; readonly assertive: string | null } {
  const count = Math.max(0, Math.floor(next.selectionCount));
  const selectionSummary = count === 0 ? 'no selection' : `${String(count)} selected`;

  if (next.toastText && next.toastText !== prev?.toastText) {
    if (next.toastTone === 'warn') {
      return { polite: null, assertive: next.toastText };
    }
    return { polite: next.toastText, assertive: null };
  }

  if (!prev || next.modeLabel !== prev.modeLabel) {
    return { polite: `${next.modeLabel} mode, ${selectionSummary}`, assertive: null };
  }

  if (count !== prev.selectionCount) {
    const polite =
      count === 0
        ? `Selection cleared in ${next.modeLabel} mode`
        : `${String(count)} selected in ${next.modeLabel} mode`;
    return { polite, assertive: null };
  }

  return { polite: null, assertive: null };
}
