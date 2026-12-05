import type { SelectionBarMode, SelectionFilterState } from '@3da/ui';

/**
 * Pick filters for one selection-bar mode: one sub-element kind at a time (Body picks whole
 * bodies), or Auto, which lets the topmost of vertex, edge and face win. X-ray lets vertices and edges on the far side be picked.
 */
export function filtersForMode(mode: SelectionBarMode, xray = false): SelectionFilterState {
  // Auto: the topmost element wins, vertex then edge then face (a body is one Select other away).
  const auto = mode === 'auto';
  return {
    body: mode === 'body',
    face: auto || mode === 'face',
    edge: auto || mode === 'edge',
    vertex: auto || mode === 'vertex',
    xray,
  };
}
