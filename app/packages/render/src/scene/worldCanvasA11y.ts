import type { SelectMode } from './selectionMarksData';

export type WorldCanvasA11ySummary = {
  readonly modeLabel?: string | undefined;
  readonly selectionCount?: number | undefined;
  readonly bodyCount?: number | undefined;
  readonly selectMode?: SelectMode | undefined;
};

/** Formats an informative accessible label for the 3D viewport canvas element. */
export function formatWorldCanvasLabel(summary: WorldCanvasA11ySummary): string {
  const rawMode = summary.modeLabel?.trim();
  const modeText = rawMode && rawMode.length > 0 ? `${rawMode} mode` : '3D view';
  const bodies = Math.max(0, Math.floor(summary.bodyCount ?? 0));
  const bodyText = `${String(bodies)} ${bodies === 1 ? 'body' : 'bodies'}`;
  const selected = Math.max(0, Math.floor(summary.selectionCount ?? 0));
  const selectionText = selected === 0 ? 'no selection' : `${String(selected)} selected`;
  const parts = [`3D viewport — ${modeText}`, bodyText, selectionText];
  if (
    summary.selectMode === 'vertex' ||
    summary.selectMode === 'edge' ||
    summary.selectMode === 'face'
  ) {
    parts.push(`${summary.selectMode} select`);
  }
  return parts.join(', ');
}
