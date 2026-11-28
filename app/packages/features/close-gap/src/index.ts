export {
  buildMergeOpenEndsCommands,
  buildMoveNodeCommands,
  type NodeEditCommandsResult,
} from './merge/commands';

export {
  DEFAULT_PICK_RADIUS_PX,
  createIdleNodeController,
  pickSketchPoint,
  type IdleNodeController,
  type IdleNodeControllerOptions,
  type IdleNodeDragState,
  type IdleNodeOutcome,
  type IdleNodeSnapshot,
} from './merge/idleController';
