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

export * from './document/machineTypes';

export * from './document/cncTypes';

export {
  DEFAULT_WORKSPACE_BRIDGE_PREFS,
  DEFAULT_WORKSPACE_NAVIGATION,
  MAX_WORKSPACE_BYTES,
  MAX_WORKSPACE_MEASUREMENTS,
  MAX_WORKSPACE_STRING,
  WORKSPACE_VERSION,
  createDefaultWorkspace,
  normalizeWorkspaceForDraw,
  normalizeWorkspaceModeForDraw,
  parseWorkspace,
  toWorkspaceJson,
  withoutSessionOnlyFields,
  type NavigationPresetId,
  type ProjectWorkspace,
  type WorkspaceBridgePrefs,
  type WorkspaceJson,
  type WorkspaceMeasurement,
  type WorkspaceMode,
  type WorkspaceNavigation,
  type WorkspacePanels,
  type WorkspaceSelection,
  type WorkspaceSketchTool,
  type WorkspaceToolPanel,
  type WorkspaceValue,
} from './document/workspace';

export {
  CURRENT_SCHEMA_VERSION,
  MATERIAL_PRESET_IDS,
  isFaceOutlineReference,
  isReferenceEntity,
  type AssemblyNode,
  type AxisNode,
  type BaseNode,
  type BasePlaneName,
  type BodyNode,
  type BodyStyle,
  type MaterialPresetId,
  type BooleanFeature,
  type BooleanOperation,
  type CameraProjection,
  type CameraState,
  type ChamferType,
  type ComponentNode,
  type ConstructionAxisSource,
  type ConstructionPointSource,
  type ContainerNode,
  type CutFeature,
  type DocumentNode,
  type EdgeRef,
  type ExtrudeDirection,
  type ExtrudeFeature,
  type ExtrudeOperation,
  type FacePlaneSource,
  type Feature,
  type FilletFeature,
  type FilletMode,
  type GeometryFeature,
  type HoleCylinderAxisSpec,
  type HoleDepth,
  type HoleFeature,
  type HoleThreadEntryMode,
  type HoleThreadSpec,
  type HoleType,
  type ImageMime,
  type ImageNode,
  type ImagePlacement,
  type LinearPatternFeature,
  type MoveFeature,
  type MoveTargetKind,
  type PatternBaseAxis,
  type PatternDirection,
  type PatternDistanceMode,
  type PatternResultMode,
  type SplitFeature,
  type SplitKeep,
  type SplitTool,
  type TopoGeomKind,
  type TopoSignature,
  type FeatureBase,
  type FeatureStatus,
  type FolderNode,
  type PlaneHingeRef,
  type PlaneNode,
  type PlaneSource,
  type PointNode,
  type ProjectedFrom,
  type ProjectDocument,
  type RevolveAngleMode,
  type RevolveAxis,
  type RevolveBaseAxis,
  type RevolveFeature,
  type RevolveOperation,
  type RollbackTarget,
  type ScanBoundsMm,
  type ScanCropBoxMm,
  type ScanNode,
  type ScanSourceFormat,
  type ScanUnit,
  type SketchArcEntity,
  type SketchCircleEntity,
  type SketchConstraint,
  type SketchConstraintKind,
  type SketchDimension,
  type SketchDimensionKind,
  type SketchEllipseEntity,
  type SketchEntity,
  type SketchLineEntity,
  type SketchNode,
  type SketchPointEntity,
  type SketchSplineEntity,
  type SplineCurveMode,
  type Vec2Mm,
  type Vec3,
  type Vec3Mm,
} from './document/types';

export * from './document/bridgeTypes';
export type * from './document/solidExtraTypes';

export {
  buildOppositeBasePlaneNode,
  findOppositeBasePlaneId,
  isOppositeBasePlane,
  sketchBasePlaneInfo,
  SKETCH_BASE_PLANES,
  type OppositeBasePlaneName,
  type SketchBasePlaneChoice,
  type SketchBasePlaneInfo,
} from './document/basePlanes';
export * from './document/featureDag';

export {
  collectComponentAnd2DSketchIds,
  createDefaultCamera,
  createDocument,
  findBasePlaneId,
  getComponentNode,
  getImageNodes,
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

export type { Command, CommandPatchResult, HistoryEntry, HistoryEntryMeta } from './commands/types';

export { createCommand } from './commands/createCommand';

export {
  addAxisCommand,
  addNodeCommand,
  addPlaneCommand,
  addPointCommand,
  removeNodeCommand,
  renameNodeCommand,
  reorderChildNodeCommand,
  reparentNodeCommand,
  setActiveComponentCommand,
  setActiveSketchCommand,
  setDisplayUnitCommand,
  setNodeLockedCommand,
  setNodeVisibilityCommand,
  updateAxisCommand,
  updatePlaneCommand,
  updatePointCommand,
  type AxisUpdatePatch,
  type PlaneUpdatePatch,
  type PointUpdatePatch,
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
export {
  setSketchPlaneCommand,
  transformPlaneCommand,
  translatePlaneCommand,
} from './commands/moveCommands';
export { renameProjectCommand } from './commands/projectCommands';
export { assignBodyMaterialCommand, clearBodyMaterialCommand } from './commands/materialCommands';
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
  breakProjectionLinkCommand,
  createSketchCommand,
  deleteSketchConstraintCommand,
  mergeSketchPointsCommand,
  removeSketchDimensionCommand,
  removeSketchEntityCommand,
  setEntityConstructionCommand,
  syncSketchReferencesCommand,
  syncSketchProjectionsCommand,
  type ProjectionPointMove,
  type ProjectionStaleFlag,
  updateSketchCircleCommand,
  updateSketchDimensionCommand,
  updateSketchPointCommand,
  type CreateSketchCommandOptions,
  type SketchDimensionPatch,
} from './commands/sketchCommands';
export { applySketchTrimCommand, type SketchTrimPatch } from './commands/sketchTrimCommand';
export { findBreakLinkTargets, type BreakLinkTargets } from './commands/projectionLink';

export {
  createSessionUndoStack,
  type SessionUndoHandler,
  type SessionUndoOutcome,
  type SessionUndoStack,
  type SessionUndoStackOptions,
} from './store/sessionUndo';

export * from './store/undoGuard';
export {
  createDocumentStore,
  type CameraChangeEvent,
  type ChangeSource,
  type DocumentChangeEvent,
  type DocumentStore,
  type DocumentStoreEvents,
  type DocumentStoreOptions,
  type HistoryMetaProvider,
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

export type * from './tools/types';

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

export {
  MODE_IDS,
  isModeId,
  toModeOption,
  type ModeCommandContribution,
  type ModeId,
  type ModeKeyContribution,
  type ModeManifest,
  type ModeModule,
  type ModeObjectKind,
  type ModeOptionDescriptor,
  type ModeRailToolDescriptor,
  type ModeSessionSlot,
} from './tools/modes';

export { createDummyPointTool, DUMMY_POINT_TOOL_ID } from './tools/dummyPointTool';

export {
  addFeatureCommand,
  removeFeatureCommand,
  renameFeatureCommand,
  reorderFeatureCommand,
  replaceFeatureCommand,
  setRollbackCommand,
  suppressFeatureCommand,
  updateBooleanFeatureCommand,
  updateFeatureCommand,
  updateLinearPatternFeatureCommand,
  updateMoveFeatureCommand,
  updateSplitFeatureCommand,
  type FeatureUpdatePatch,
  type GeometryFeaturePatch,
  type SolidPartExtraFeature,
} from './commands/featureCommands';
export {
  buildDeleteFeatureCommands,
  findDependentFeatures,
  type DependentFeatureRef,
} from './commands/featureDelete';
export {
  DEFAULT_IMAGE_DPI,
  DEFAULT_IMAGE_OPACITY,
  DEFAULT_MM_PER_PIXEL,
  IMAGE_MAX_BYTES,
  IMAGE_MAX_COUNT,
  IMAGE_MAX_PIXELS,
  IMAGE_VALID_MIMES,
  assertValidImageNode,
  resolveImageSizeMm,
  validateDocumentNodes,
} from './document/imageValidation';
export {
  IMAGES_FOLDER_NAME,
  addImageCommand,
  ensureImagesFolderCommand,
  findImagesFolder,
  removeImageCommand,
  updateImageCommand,
  type UpdateImagePatch,
} from './commands/imageCommands';
export { canonicalizeEdgeRef, edgeRefKey } from './document/edgeRefs';
export {
  SPLIT_TILT_MAX_DEG,
  baseSplitPlaneBasis,
  clampSplitTiltDeg,
  computeBodyMidpointOffsetMm,
  computeSplitPlaneFrame,
  faceSplitPlaneBasis,
  projectPointOntoPlane,
  type SplitPlaneBasis,
} from './document/splitPlaneMath';
export {
  IDENTITY_SCALE,
  MAX_SCALE_FACTOR,
  MIN_SCALE_FACTOR,
  clampScaleFactor,
  isIdentityScale,
  isUniformScale,
  isZeroVec3Deg,
  inverseTransformPointTransform,
  rotateVec3EulerDeg,
  transformPointEulerDeg,
  transformPointTransform,
} from './math/vec3Euler';
export type * from './document/camTypes';
export * from './commands/camCommands';
export * from './store/timeCursor';
export * from './document/motionTypes';
export {
  clampJointValue,
  evaluateJointValues,
  evaluateMotionTransforms,
  evaluateTrackValue,
  identityMat4,
  isIdentityMat4,
  jointLocalMatrix,
  motionBodiesUnder,
  multiplyMat4,
  normalizeAxis,
  rotationAboutAxisMat4,
  translationAlongAxisMat4,
  type Mat4Elements,
  type MotionPoseOverrides,
} from './document/motionKinematics';
export {
  addMotionJointCommand,
  removeMotionJointCommand,
  removeMotionKeyCommand,
  setMotionDurationCommand,
  setMotionKeyCommand,
  updateMotionJointCommand,
} from './commands/motionCommands';
export * from './featureFlags';
export {
  SCAN_MAX_BYTES,
  SCAN_MAX_COUNT,
  SCAN_MAX_DISPLAY_POINTS,
  SCAN_MAX_POINTS,
  assertValidScanNode,
  getScanNodes,
  isScanNode,
} from './document/scanHelpers';
export {
  MESH_MAX_BYTES,
  MESH_MAX_COUNT,
  MESH_TRIANGLE_CAP,
  MESH_TRIANGLE_WARN,
  type BodyGeometryKind,
  type MeshRef,
  type MeshSourceKind,
} from './document/meshTypes';
export {
  addMeshBodyCommand,
  removeMeshBodyCommand,
  setMeshRefCommand,
} from './commands/meshCommands';
export {
  assertMeshBodyCount,
  assertValidBodyGeometry,
  getMeshBodies,
  isMeshBody,
  meshAttachmentPath,
} from './document/meshHelpers';
export {
  addScanNodeCommand,
  removeScanNodeCommand,
  updateScanNodeCommand,
  type ScanUpdatePatch,
} from './commands/scanCommands';
export * from './document/parametricTypes';
export {
  applyParametricObjectCommand,
  removeParametricObjectCommand,
  renameParametricObjectCommand,
  type ApplyParametricObjectInput,
  type ParametricBasePlane,
  type ParametricChamferedRectBuildSpec,
  type ParametricCircleBuildSpec,
  type ParametricContourBuildSpec,
  type ParametricContourPoint,
  type ParametricContourSegment,
  type ParametricFeatureBuildSpec,
  type ParametricPlaneBuildSpec,
  type ParametricPlaneFrameSpec,
  type ParametricPolygonBuildSpec,
  type ParametricRectBuildSpec,
  type ParametricRoundedRectBuildSpec,
  type ParametricSketchBuildSpec,
} from './commands/parametricCommands';
export * from './commands/sketch3dCommands';
export * from './document/sketch3dTypes';
export * from './document/drawTypes';
export * from './document/electronicsTypes';
export * from './document/electronicsLibraryTypes';
export * from './document/electronicsValidation';
export * from './document/pcb3dOverlayTypes';
export * from './document/blueprintTypes';
export * from './document/blueprintValidation';
export * from './document/measureTypes';
export * from './document/measureValidation';
export * from './commands/drawCommands';
export * from './commands/electronicsCommands';
export * from './commands/blueprintCommands';
export * from './commands/measureCommands';
export {
  acquireGizmoCameraLock,
  isGizmoCameraLocked,
  resetGizmoCameraLocks,
  subscribeGizmoCameraLock,
} from './gizmoCameraLock';
export * from './camera/imperativeCameraHost';
export * from './featureHost/index';
export { parseObjRaw, type ParsedRawMeshData } from './tools/objRawParser';
export { parsePlyRaw } from './tools/plyRawParser';
export * from './threads/index';
