import type { SelectionBarMode, SelectionFilterState } from '@3da/ui';

/**
 * Pick filters for one selection-bar mode: one sub-element kind at a time (Body picks whole
 * bodies). X-ray lets vertices and edges on the far side be picked.
 */
export function filtersForMode(mode: SelectionBarMode, xray = false): SelectionFilterState {
  return {
    body: mode === 'body',
    face: mode === 'face',
    edge: mode === 'edge',
    vertex: mode === 'vertex',
    xray,
  };
}
