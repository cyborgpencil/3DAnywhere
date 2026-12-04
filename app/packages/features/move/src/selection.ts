import type { MoveSelection } from './types';

export const EMPTY_MOVE_SELECTION: MoveSelection = {
  solids: [],
  sketches: [],
  planes: [],
  entities: null,
};

export function isEmptyMoveSelection(selection: MoveSelection): boolean {
  return (
    selection.solids.length === 0 &&
    selection.sketches.length === 0 &&
    selection.planes.length === 0 &&
    (selection.entities === null || selection.entities.entityIds.length === 0)
  );
}
