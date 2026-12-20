export {
  DEFAULT_AUTOSAVE_DEBOUNCE_MS,
  MAX_SNAPSHOTS_PER_PROJECT,
  StorageQuotaError,
  isQuotaExceededError,
  type AutosaveController,
  type AutosaveControllerOptions,
  type IndexStoreBackend,
  type LaunchController,
  type LaunchControllerOptions,
  type LaunchResult,
  type LaunchState,
  type LaunchStatus,
  type ProjectIndexEntry,
  type ProjectStorage,
  type ProjectStorageOptions,
  type RawFileBackend,
  type RecoveryCandidate,
  type SnapshotManifest,
  type SnapshotMeta,
  type SnapshotReason,
  type StorageEstimate,
  type StorageFullEvent,
  type StorageMeta,
  type StoragePersistence,
  type StorageWriteOperation,
  type StoredProjectFile,
  type StoredSnapshot,
  type StoredWorkspaceFile,
  type VisibilityTarget,
  type WorkspaceSource,
  type ProjectOpenedEvent,
} from './storage/types';

export {
  createBrowserStoragePersistence,
  createMemoryStoragePersistence,
  type MemoryStoragePersistence,
  type MemoryStoragePersistenceOptions,
  type StorageManagerLike,
} from './storage/persistence';

export {
  createMemoryFileBackend,
  createMemoryIndexBackend,
  type MemoryFileBackend,
  type MemoryFileBackendOptions,
  type MemoryFileOperation,
} from './storage/memoryBackend';

export {
  createOpfsFileBackend,
  isOpfsSupported,
  type OpfsFileBackendOptions,
} from './storage/opfsBackend';

export { createIndexedDbIndexBackend, isIndexedDbSupported } from './storage/indexedDbIndex';

export {
  createDefaultProjectStorage,
  createMemoryProjectStorage,
  createProjectStorage,
  writeTextAtomic,
} from './storage/projectStorage';

export { createAutosaveController } from './storage/autosave';

export {
  createWorkspaceAutosave,
  type WorkspaceAutosave,
  type WorkspaceAutosaveOptions,
} from './storage/workspaceAutosave';

export { createLaunchController } from './storage/launchController';

export {
  STORAGE_CRITICAL_THRESHOLD,
  STORAGE_WARNING_THRESHOLD,
  checkStorageQuotaWarning,
  evaluateStorageQuota,
  formatStorageBytes,
  formatStorageQuotaSummary,
  type StorageQuotaLevel,
  type StorageQuotaStatus,
} from './storage/storageQuotaWarning';

export {
  IMPORT_MAX_3MF_NESTING,
  IMPORT_MAX_COMPRESSION_RATIO,
  IMPORT_MAX_INPUT_BYTES,
  IMPORT_MAX_TRIANGLES,
  IMPORT_MAX_UNZIPPED_BYTES,
  IMPORT_TIMEOUT_MS,
  ImportSafetyError,
  PROJECT_WITH_IMAGES_MAX_INPUT_BYTES,
  PROJECT_WITH_IMAGES_MAX_UNZIPPED_BYTES,
  assertInputSize,
  assertSafeXml,
  assertSafeZipPath,
  assertTriangleCount,
  assertUnzippedBudget,
  withImportTimeout,
  type ImportSafetyCode,
} from './safety/caps';

export { meshFromTessellation, parseStl, writeBinaryStl, type ImportedMesh } from './stl/stlCodec';

export {
  layFlatForPrint,
  type LayFlatInput,
  type LayFlatOptions,
  type LayFlatResult,
  type OrientationId,
} from './print/layFlatLayout';

export { parseThreeMf, writeThreeMf, detectThreeMfUnit } from './threemf/threeMfCodec';
export { parseObjMesh, writeObjMesh } from './mesh/objCodec';
export { parsePlyMesh } from './mesh/plyCodec';
export { parseGltfMesh, writeGlbMesh } from './mesh/gltfCodec';

export {
  DEFAULT_APP_VERSION,
  PROJECT_ARCHIVE_FORMAT,
  migrateDocument,
  needsMigration,
} from './project/migrations';

export {
  packProjectArchive,
  unpackProjectArchive,
  type PackProjectArchiveInput,
  type ProjectArchive,
} from './project/archive';

export {
  commandsForSvgImport,
  SVG_JOIN_MM,
  type SvgImportBuild,
  type SvgImportPlace,
} from './svg/svgEntities';
export type { SvgCurveMode, SvgEllipseMode } from './svg/svgCurves';
export {
  formatSvgFoundLines,
  formatSvgImportReportText,
  formatSvgNotReadSummary,
  formatSvgSkippedSummary,
  type SvgFoundCounts,
  type SvgFoundLines,
  type SvgImportCounts,
  type SvgImportReportData,
  type SvgNotReadCounts,
  type SvgUseMode,
} from './svg/svgReport';
export {
  parseSvgMarkup,
  parsedSvgSize,
  SVG_MAX_CHARS,
  SVG_MAX_DEPTH,
  SVG_MAX_NODES,
  type ParsedSvg,
  type ParsedSvgShape,
  type SvgImportOptions,
} from './svg/svgImport';
export {
  DEFAULT_SVG_STROKE_WIDTH_MM,
  defaultExportScope,
  exportableSelectedEntityIds,
  getDocumentSketches,
  getVisibleSketches,
  isSketchVisible,
  resolveExportSketch,
  resolveExportTargets,
  shapesToPreviewSvg,
  sketchesToSvg,
  sketchToSvg,
  svgFileName,
  type SvgArtboardBackgroundOptions,
  type SvgArtboardExportOptions,
  type SvgConstructionMode,
  type SvgExportCurves,
  type SvgExportLayers,
  type SvgExportOptions,
  type SvgExportScope,
  type SvgExportTargets,
  type SvgExportUnit,
} from './svg/svgExport';
export { parseSvgPath, type UserCurve, type UserSubpath } from './svg/svgPath';
export { detectedSvgUnit, MM_PER_SVG_UNIT, parseSvgLength, type SvgUnitName } from './svg/svgUnits';

export {
  DIAGNOSTICS_LOG_FILE,
  DIAGNOSTICS_MAX_BYTES,
  DIAGNOSTICS_MAX_ENTRIES,
  createDiagnosticsLogger,
  getAppDiagnosticsLogger,
  scrubDiagnosticsText,
  type DiagnosticsEntry,
  type DiagnosticsLevel,
  type DiagnosticsLogger,
  type DiagnosticsLoggerOptions,
} from './storage/diagnosticsLog';

export {
  CRASH_LOG_DB_NAME,
  CRASH_LOG_MAX_ENTRIES,
  createCrashLogStore,
  getAppCrashLog,
  scrubCrashText,
  type CrashErrorSource,
  type CrashLogEntry,
  type CrashLogInput,
  type CrashLogStore,
  type CrashLogStoreOptions,
  type CrashReportMeta,
} from './storage/crashLog';

export {
  downloadFile,
  formatShareExportToast,
  isAbortError,
  isChromiumWebSharePermittedFile,
  isFileShareSupported,
  shareExportFile,
  shareOrDownloadFile,
  wrapFileAsTextPlain,
  type ShareExportResult,
  type ShareOrDownloadResult,
} from './project/share';
export {
  detectImportKind,
  fileNameWithExtension,
  inspectImport3dHeader,
  IMPORT_UNIT_TO_MM,
  type Import3dInspection,
  type Import3dKind,
  type ImportFileKind,
  type ImportUnit,
} from './project/detectKind';
export {
  imageAttachmentPath,
  imageExtensionForMime,
  inspectAndStripImage,
  sniffImageMime,
  type InspectImageOptions,
  type InspectedImage,
} from './images/imageSafety';
export {
  analyzeMeshesPrintability,
  type PrintabilityCheckOptions,
  type PrintabilityMeshInput,
  type PrintabilityOverlayData,
  type PrintabilitySummary,
} from './print/printabilityCheck';
