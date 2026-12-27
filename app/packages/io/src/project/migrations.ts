import { CURRENT_SCHEMA_VERSION, type ProjectDocument } from '@3da/core';
import { ImportSafetyError } from '../safety/caps';

export const PROJECT_ARCHIVE_FORMAT = '3da';
export const DEFAULT_APP_VERSION = '0.0.0';

type Migration = (document: ProjectDocument) => ProjectDocument;

/**
 * One migration per schema version (`ARCHITECTURE.md` §14): the key is the version a file was
 * saved with, the function lifts it one version up. Schema 2 adds the workspace section beside
 * the document; schema 3 adds optional `ImageNode` entries; schema 4 adds `LinearPatternFeature`;
 * schema 5 adds `camera`/`free` plane sources, Extrude/Revolve `intersect`, and `MoveFeature.rotationDeg`;
 * schema 6 adds angled/face-offset construction `PlaneSource`, `AxisNode.source`, `PointNode`, and `axis-node` Revolve;
 * schema 7 adds `Shell`, `Draft`, `Sweep`, `Loft`, `CircularPattern`, `MirrorBody`, and `DirectEdit` features;
 * schema 8 adds optional `ProjectDocument.cam` (stock/WCS setup, tool library, CAM operations);
 * schema 9 adds optional `ProjectDocument.bodyStyles`;
 * schema 10 adds `BridgeFeature`;
 * schema 11 adds additive CAM v1 multi-setup, materials, holders, 9 WCS, and 2.5D operation types;
 * schema 12 adds `ScanNode` for 3D point-cloud and reconstructed mesh scans;
 * schema 13 adds optional `BodyNode.geometry` / `meshRef` / `sourceKind` for editable polygon meshes;
 * schema 14 adds `SketchNode.space`, `SketchPointEntity.zMm`, 3D constraints, and `'distance-z'` dimensions;
 * schema 15 adds additive `TopoSignature` metadata on `FacePlaneSource` and `EdgeRef` for parametric DAG topological naming;
 * schema 16 adds `FolderNode.role = '2d'`, `DrawLayerNode`, and `SvgDocumentNode` for unified Draw Mode;
 * schema 17 adds optional `ProjectDocument.parameters` and `ProjectDocument.measureSets` for Measure Mode Phase 2;
 * schema 18 adds optional `ProjectDocument.electronics` for unified Electronics Mode;
 * schema 19 adds additive `ScanNode` layer/transform/original fields (`stl` format) and optional `ProjectDocument.scanRe`.
 */
const MIGRATIONS: Readonly<Record<number, Migration>> = {
  1: (document) => ({ ...document, schemaVersion: 2 }),
  2: (document) => ({ ...document, schemaVersion: 3 }),
  3: (document) => ({ ...document, schemaVersion: 4 }),
  4: (document) => ({ ...document, schemaVersion: 5 }),
  5: (document) => ({ ...document, schemaVersion: 6 }),
  6: (document) => ({ ...document, schemaVersion: 7 }),
  7: (document) => ({ ...document, schemaVersion: 8 }),
  8: (document) => ({ ...document, schemaVersion: 9 }),
  9: (document) => ({ ...document, schemaVersion: 10 }),
  10: (document) => ({ ...document, schemaVersion: 11 }),
  11: (document) => ({ ...document, schemaVersion: 12 }),
  12: (document) => ({ ...document, schemaVersion: 13 }),
  13: (document) => ({ ...document, schemaVersion: 14 }),
  14: (document) => ({ ...document, schemaVersion: 15 }),
  15: (document) => ({ ...document, schemaVersion: 16 }),
  16: (document) => ({ ...document, schemaVersion: 17 }),
  17: (document) => ({ ...document, schemaVersion: 18 }),
  18: (document) => ({ ...document, schemaVersion: 19 }),
};

/** True when a stored or opened document is older than this app's schema. */
export function needsMigration(document: ProjectDocument): boolean {
  return document.schemaVersion < CURRENT_SCHEMA_VERSION;
}

/** Migrates an opened document to the current schema, or refuses a newer file. */
export function migrateDocument(document: ProjectDocument): ProjectDocument {
  if (document.schemaVersion > CURRENT_SCHEMA_VERSION) {
    throw new ImportSafetyError(
      'unsupported',
      `This project was saved with schema ${String(document.schemaVersion)} and needs a newer app.`,
    );
  }
  if (!Number.isInteger(document.schemaVersion) || document.schemaVersion < 1) {
    throw new ImportSafetyError('corrupt', 'The project file has an invalid schema version.');
  }
  let current = document;
  while (current.schemaVersion < CURRENT_SCHEMA_VERSION) {
    const step = MIGRATIONS[current.schemaVersion];
    if (!step) {
      throw new ImportSafetyError('corrupt', 'The project file has an invalid schema version.');
    }
    current = step(current);
  }
  return current;
}
