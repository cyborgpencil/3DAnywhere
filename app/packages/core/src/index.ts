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
  DEFAULT_SKETCH_LAYER_COLOR,
  DEFAULT_SKETCH_LAYER_ID,
  SKETCH_LAYER_INTENTS,
  SKETCH_LAYER_PALETTE,
  createDefaultSketchLayer,
  getActiveSketchLayerId,
  getSketchLayers,
  nextDefaultLayerSpec,
  resolveEntityLayer,
  resolveEntityLayerId,
  type SketchLayer,
  type SketchLayerIntent,
} from './document/layers';

export {
  DEFAULT_KNIFE_DOWN_Z_MM,
  DEFAULT_KNIFE_OFFSET_MM,
  DEFAULT_KNIFE_SWIVEL_DEG,
  DEFAULT_KNIFE_UP_Z_MM,
  DEFAULT_LASER_KERF_MM,
  DRAG_KNIFE_FEED_MM_PER_MIN,
  MAX_KNIFE_OFFSET_MM,
  MAX_KNIFE_SWIVEL_DEG,
  MAX_LASER_KERF_MM,
  MIN_KNIFE_OFFSET_MM,
  MIN_KNIFE_SWIVEL_DEG,
  MIN_LASER_KERF_MM,
  createDefaultMachineExportSettings,
  defaultExportFileName,
  defaultGcodeFileName,
  defaultLayerSettingFor,
  isMachineDxfFormat,
  machineFileExtension,
  normalizeDragKnifeFormat,
  normalizeLaserFormat,
  reconcileMachineExportSettings,
  swapMachineFileExtension,
  type DragKnifeFormat,
  type ExportFileExtension,
  type LaserFormat,
  type LaserPowerMode,
  type MachineController,
  type MachineCutOrder,
  type MachineExportSettings,
  type MachineFileExtension,
  type MachineKind,
  type MachineLayerSetting,
  type PenLiftMode,
} from './document/machineTypes';

export {
  CURRENT_SCHEMA_VERSION,
  isReferenceEntity,
  type AssemblyNode,
  type AxisNode,
  type BaseNode,
  type BasePlaneName,
  type BodyNode,
  type BooleanFeature,
  type BooleanOperation,
  type CameraProjection,
  type CameraState,
  type ChamferType,
  type ComponentNode,
  type ContainerNode,
  type CutFeature,
  type DocumentNode,
  type EdgeRef,
  type ExtrudeDirection,
  type ExtrudeFeature,
  type FacePlaneSource,
  type Feature,
  type FilletFeature,
  type FilletMode,
  type GeometryFeature,
  type HoleDepth,
  type HoleFeature,
  type HoleType,
  type MoveFeature,
  type MoveTargetKind,
  type SplitFeature,
  type SplitKeep,
  type SplitTool,
  type FeatureBase,
  type FeatureStatus,
  type FolderNode,
  type PlaneNode,
  type PlaneSource,
  type ProjectDocument,
  type RevolveAngleMode,
  type RevolveAxis,
  type RevolveBaseAxis,
  type RevolveFeature,
  type RevolveOperation,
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
  findBasePlaneId,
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
  reorderChildNodeCommand,
  reparentNodeCommand,
  setActiveComponentCommand,
  setActiveSketchCommand,
  setDisplayUnitCommand,
  setNodeLockedCommand,
  setNodeVisibilityCommand,
} from './commands/treeCommands';

export { duplicateNodeCommand } from './commands/treeDuplicate';

export {
  PASTE_OFFSET_MM,
  buildCloneSketchEntitiesCommands,
  buildDeleteBodyCommands,
  buildDeleteSketchEntitiesCommands,
  buildDuplicateBodyCommands,
  findBodyForFeature,
  type ClonedEntities,
} from './commands/entityClipboard';
export { setSketchPlaneCommand, translatePlaneCommand } from './commands/moveCommands';
export { renameProjectCommand } from './commands/projectCommands';
export {
  addSketchLayerCommand,
  ensureSketchLayers,
  moveEntitiesToLayerCommand,
  setActiveSketchLayerCommand,
  setMachineExportSettingsCommand,
  updateSketchLayerCommand,
  type SketchLayerPatch,
} from './commands/layerCommands';

export {
  addSketchConstraintCommand,
  addSketchDimensionCommand,
  addSketchEntitiesCommand,
  addSketchEntityCommand,
  createSketchCommand,
  deleteSketchConstraintCommand,
  mergeSketchPointsCommand,
  removeSketchDimensionCommand,
  removeSketchEntityCommand,
  setEntityConstructionCommand,
  syncSketchReferencesCommand,
  updateSketchCircleCommand,
  updateSketchDimensionCommand,
  updateSketchPointCommand,
  type CreateSketchCommandOptions,
  type SketchDimensionPatch,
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

export {
  applyViewGestureToCamera,
  type AppActionId,
  type InputModifiers,
  type NormalizedIntent,
  type Point2D,
  type ToolEvent,
  type ViewGestureEvent,
} from './tools/events';

export type {
  AppMode,
  IconId,
  ParamFieldSchema,
  ParamFieldState,
  ParamSchema,
  ParamValue,
  PickResult,
  PreviewArc,
  PreviewCircle,
  PreviewDimension,
  PreviewDimensionStyle,
  PreviewGeometry,
  PreviewOverConstraint,
  PreviewPoint,
  PreviewSegment,
  RailGroup,
  SnapExtraPoint,
  SnapKind,
  SnapQueryOptions,
  SnapResult,
  Tool,
  ToolContext,
  ToolLeaveState,
  ToolSession,
  ToolSolvePreviewResult,
  ToolSolverFacade,
} from './tools/types';

export { CANVAS_ORBIT_RAD_PER_PX, orbitCameraWithPointer } from './tools/orbitTurn';
export { createToolRegistry, type ToolRegistry } from './tools/registry';

export {
  createToolManager,
  type ActivateToolOptions,
  type ActivateToolResult,
  type DeactivateToolResult,
  type LeaveToolForce,
  type ToolManager,
  type ToolManagerOptions,
  type ToolManagerSnapshot,
} from './tools/manager';

export { createDummyPointTool, DUMMY_POINT_TOOL_ID } from './tools/dummyPointTool';

export {
  addFeatureCommand,
  removeFeatureCommand,
  reorderFeatureCommand,
  setRollbackCommand,
  suppressFeatureCommand,
  updateBooleanFeatureCommand,
  updateFeatureCommand,
  updateSplitFeatureCommand,
  type FeatureUpdatePatch,
  type GeometryFeaturePatch,
} from './commands/featureCommands';
