export {
  DEFAULT_DISPLAY_UNIT,
  DEFAULT_PRECISION_BY_UNIT,
  MM_PER_INCH,
  defaultUnitSettings,
  displayToMm,
  formatLength,
  isDisplayUnit,
  mmToDisplay,
  parseLengthInput,
  precisionToDecimals,
  roundToPrecision,
  type DisplayUnit,
  type FormatLengthOptions,
  type UnitSettings,
} from './units/units';

export { createId, type IdGenerator, type NodeId } from './document/ids';

export {
  CURRENT_SCHEMA_VERSION,
  type AssemblyNode,
  type AxisNode,
  type BaseNode,
  type BasePlaneName,
  type BodyNode,
  type CameraProjection,
  type CameraState,
  type ComponentNode,
  type ContainerNode,
  type CutFeature,
  type DocumentNode,
  type ExtrudeDirection,
  type ExtrudeFeature,
  type Feature,
  type FeatureBase,
  type FeatureStatus,
  type FolderNode,
  type PlaneNode,
  type PlaneSource,
  type ProjectDocument,
  type RollbackTarget,
  type SketchArcEntity,
  type SketchCircleEntity,
  type SketchConstraint,
  type SketchConstraintKind,
  type SketchDimension,
  type SketchDimensionKind,
  type SketchEntity,
  type SketchLineEntity,
  type SketchNode,
  type SketchPointEntity,
  type SketchSplineEntity,
  type Vec2Mm,
  type Vec3,
  type Vec3Mm,
} from './document/types';

export {
  createDefaultCamera,
  createDocument,
  getComponentNode,
  getNode,
  getNodeChildren,
  getSketchNode,
  isContainerNode,
  type CreateDocumentOptions,
} from './document/factory';

export {
  createEventEmitter,
  type EventEmitter,
  type EventListener,
  type Unsubscribe,
} from './events/emitter';

export {
  applyStatePatches,
  castDraft,
  produceStatePatches,
  type Draft,
  type Objectish,
  type Patch,
} from './commands/immer';

export type { Command, CommandPatchResult, HistoryEntry } from './commands/types';

export { createCommand } from './commands/createCommand';

export {
  addNodeCommand,
  removeNodeCommand,
  renameNodeCommand,
  renameProjectCommand,
  reorderChildNodeCommand,
  setActiveSketchCommand,
  setDisplayUnitCommand,
  setNodeLockedCommand,
  setNodeVisibilityCommand,
} from './commands/treeCommands';

export {
  addSketchConstraintCommand,
  addSketchEntityCommand,
  deleteSketchConstraintCommand,
  removeSketchEntityCommand,
  updateSketchPointCommand,
} from './commands/sketchCommands';

export {
  createSessionUndoStack,
  type SessionUndoHandler,
  type SessionUndoOutcome,
  type SessionUndoStack,
  type SessionUndoStackOptions,
} from './store/sessionUndo';

export {
  createDocumentStore,
  type CameraChangeEvent,
  type ChangeSource,
  type DocumentChangeEvent,
  type DocumentStore,
  type DocumentStoreEvents,
  type DocumentStoreOptions,
  type HistorySnapshot,
  type RedoResult,
  type Transaction,
  type UndoResult,
} from './store/documentStore';
