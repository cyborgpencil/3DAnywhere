import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import {
  parseWorkspace,
  validateDocumentNodes,
  withoutSessionOnlyFields,
  type ProjectDocument,
  type ProjectWorkspace,
} from '@3da/core';
import {
  IMPORT_MAX_INPUT_BYTES,
  IMPORT_MAX_UNZIPPED_BYTES,
  ImportSafetyError,
  PROJECT_WITH_IMAGES_MAX_INPUT_BYTES,
  PROJECT_WITH_IMAGES_MAX_UNZIPPED_BYTES,
  assertInputSize,
  assertSafeZipPath,
  assertUnzippedBudget,
} from '../safety/caps';
import {
  DEFAULT_APP_VERSION,
  PROJECT_ARCHIVE_FORMAT,
  migrateDocument,
  needsMigration,
} from './migrations';
import { validateBlueprints } from './validateBlueprints';
import { validateCamProjectData } from './validateCam';
import { validateMotionProjectData } from './validateMotion';
import { validateDocumentFeatures } from './validateFeatures';
import { validateMaterialsData } from './validateMaterials';
import { validateParametricObjects } from './validateParametric';
import { validateSolidExtraFeature } from './validateSolidExtra';

export { DEFAULT_APP_VERSION, PROJECT_ARCHIVE_FORMAT, migrateDocument, needsMigration };

export type ProjectArchive = {
  readonly format: typeof PROJECT_ARCHIVE_FORMAT;
  readonly schemaVersion: number;
  readonly appVersion: string;
  readonly savedAt: number;
  readonly document: ProjectDocument;
  /** Schema 2 workspace section; null for schema 1 files or when the section is missing. */
  readonly workspace: ProjectWorkspace | null;
  readonly attachments: Readonly<Record<string, Uint8Array>>;
};

export type PackProjectArchiveInput = {
  readonly document: ProjectDocument;
  readonly appVersion?: string | undefined;
  readonly savedAt?: number | undefined;
  readonly workspace?: ProjectWorkspace | null | undefined;
  readonly attachments?: Readonly<Record<string, Uint8Array>> | undefined;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

const BOOLEAN_OPERATIONS = new Set(['union', 'subtract', 'intersect']);

function isPositiveFinite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}
function validateBooleanFeature(feature: Record<string, unknown>): void {
  const validOp =
    typeof feature.operation === 'string' && BOOLEAN_OPERATIONS.has(feature.operation);
  const validTarget = typeof feature.targetBodyId === 'string';
  const validTools =
    Array.isArray(feature.toolBodyIds) &&
    feature.toolBodyIds.length > 0 &&
    feature.toolBodyIds.every((id) => typeof id === 'string');
  const validKeep = typeof feature.keepTools === 'boolean';
  if (!validOp || !validTarget || !validTools || !validKeep) {
    throw new ImportSafetyError('corrupt', 'A Boolean feature has invalid fields.');
  }
}

function isValidOptionalSplitTilt(value: unknown): boolean {
  return value === undefined || (typeof value === 'number' && Number.isFinite(value));
}

function isValidSplitTool(tool: unknown, targetBodyId: string): boolean {
  if (!isRecord(tool)) return false;
  if (tool.kind === 'plane') {
    return (
      (tool.plane === 'XY' || tool.plane === 'XZ' || tool.plane === 'YZ') &&
      typeof tool.offsetMm === 'number' &&
      Number.isFinite(tool.offsetMm) &&
      isValidOptionalSplitTilt(tool.tiltUDeg) &&
      isValidOptionalSplitTilt(tool.tiltVDeg)
    );
  }
  if (tool.kind === 'face') {
    return (
      isRecord(tool.face) &&
      tool.face.kind === 'face' &&
      isNonEmptyString(tool.face.featureId) &&
      isNonEmptyString(tool.face.role) &&
      typeof tool.offsetMm === 'number' &&
      Number.isFinite(tool.offsetMm) &&
      isValidOptionalSplitTilt(tool.tiltUDeg) &&
      isValidOptionalSplitTilt(tool.tiltVDeg)
    );
  }
  if (tool.kind === 'sketch') {
    return isNonEmptyString(tool.sketchId);
  }
  if (tool.kind === 'body') {
    return isNonEmptyString(tool.toolBodyId) && tool.toolBodyId !== targetBodyId;
  }
  return false;
}

function validateSplitFeature(raw: Record<string, unknown>): void {
  if (typeof raw.bodyId !== 'string' || raw.bodyId.length === 0) {
    throw new ImportSafetyError(
      'corrupt',
      'The project document contains an invalid split feature.',
    );
  }
  const validTool = isValidSplitTool(raw.tool, raw.bodyId);
  const validKeep = raw.keep === 'both' || raw.keep === 'a' || raw.keep === 'b';
  if (!validTool || !validKeep) {
    throw new ImportSafetyError(
      'corrupt',
      'The project document contains an invalid split feature.',
    );
  }
}

function validateFilletEdgeRef(edge: unknown): boolean {
  if (!isRecord(edge)) return false;
  return (
    isNonEmptyString(edge.featureId) && isNonEmptyString(edge.roleA) && isNonEmptyString(edge.roleB)
  );
}

function validateFilletFeature(raw: Record<string, unknown>): void {
  const modeOk = raw.mode === 'fillet' || raw.mode === 'chamfer';
  const edgesOk = Array.isArray(raw.edges) && raw.edges.every(validateFilletEdgeRef);
  const radiusOk = isPositiveFinite(raw.radiusMm);
  const chainOk = typeof raw.tangentChain === 'boolean';
  const chamferTypeOk =
    raw.chamferType === undefined ||
    raw.chamferType === 'equal' ||
    raw.chamferType === 'two-distances' ||
    raw.chamferType === 'distance-angle';
  const dist1Ok = raw.distanceMm === undefined || isPositiveFinite(raw.distanceMm);
  const dist2Ok = raw.distance2Mm === undefined || isPositiveFinite(raw.distance2Mm);
  const angleOk =
    raw.angleDeg === undefined ||
    (typeof raw.angleDeg === 'number' &&
      Number.isFinite(raw.angleDeg) &&
      raw.angleDeg > 0 &&
      raw.angleDeg < 90);
  if (
    !modeOk ||
    !edgesOk ||
    !radiusOk ||
    !chainOk ||
    !chamferTypeOk ||
    !dist1Ok ||
    !dist2Ok ||
    !angleOk
  ) {
    throw new ImportSafetyError(
      'corrupt',
      'The project document contains an invalid fillet feature.',
    );
  }
}

function isValidPatternDirection(direction: unknown): boolean {
  if (!isRecord(direction)) return false;
  if (direction.kind === 'base') {
    return (
      (direction.axis === 'x' || direction.axis === 'y' || direction.axis === 'z') &&
      (direction.flip === undefined || typeof direction.flip === 'boolean')
    );
  }
  if (direction.kind === 'vector') {
    const v = direction.dir;
    if (!isRecord(v)) return false;
    const okVec =
      typeof v.x === 'number' &&
      Number.isFinite(v.x) &&
      typeof v.y === 'number' &&
      Number.isFinite(v.y) &&
      typeof v.z === 'number' &&
      Number.isFinite(v.z) &&
      Math.hypot(v.x, v.y, v.z) > 1e-9;
    return okVec && (direction.label === undefined || typeof direction.label === 'string');
  }
  return false;
}

function isValidFiniteVec3(v: unknown): boolean {
  return (
    isRecord(v) &&
    typeof v.x === 'number' &&
    Number.isFinite(v.x) &&
    typeof v.y === 'number' &&
    Number.isFinite(v.y) &&
    typeof v.z === 'number' &&
    Number.isFinite(v.z)
  );
}

function isValidCircularAxis(axis: unknown): boolean {
  if (!isRecord(axis)) return false;
  if (axis.kind === 'base') {
    return axis.axis === 'x' || axis.axis === 'y' || axis.axis === 'z';
  }
  if (axis.kind === 'axis-node') return isNonEmptyString(axis.axisId);
  if (axis.kind === 'point-normal') {
    const dir = axis.dir;
    return (
      isValidFiniteVec3(axis.originMm) &&
      isRecord(dir) &&
      isValidFiniteVec3(dir) &&
      Math.hypot(Number(dir.x), Number(dir.y), Number(dir.z)) > 1e-9 &&
      (axis.label === undefined || typeof axis.label === 'string')
    );
  }
  return false;
}

function validateLinearPatternExtras(raw: Record<string, unknown>): boolean {
  const tk = raw.targetKind;
  if (tk !== undefined && tk !== 'bodies' && tk !== 'features') return false;
  if (tk === 'features') {
    if (!Array.isArray(raw.featureIds) || raw.featureIds.length === 0) return false;
    if (!raw.featureIds.every(isNonEmptyString)) return false;
  } else if (
    raw.featureIds !== undefined &&
    (!Array.isArray(raw.featureIds) || !raw.featureIds.every(isNonEmptyString))
  ) {
    return false;
  }
  const arr = raw.arrangement;
  if (arr !== undefined && arr !== 'linear' && arr !== 'grid' && arr !== 'circular') return false;
  if (arr === 'grid') {
    const c2 = raw.count2;
    const countOk =
      typeof c2 === 'number' &&
      Number.isInteger(c2) &&
      c2 >= 2 &&
      c2 <= 200 &&
      Number(raw.count) * c2 <= 200;
    const m2 = raw.distanceMode2;
    const mode2Ok = m2 === undefined || m2 === 'spacing' || m2 === 'total';
    if (
      !isValidPatternDirection(raw.direction2) ||
      !countOk ||
      !mode2Ok ||
      !isPositiveFinite(raw.distance2Mm)
    ) {
      return false;
    }
  }
  if (arr === 'circular') {
    const ang = raw.totalAngleDeg;
    const am = raw.angleMode;
    const cm = raw.centerMode;
    if (!isValidCircularAxis(raw.circularAxis)) return false;
    if (!isPositiveFinite(ang) || ang > 360) return false;
    if (am !== undefined && am !== 'total' && am !== 'spacing') return false;
    if (raw.centerMm !== undefined && !isValidFiniteVec3(raw.centerMm)) return false;
    if (cm !== undefined && cm !== 'body-center' && cm !== 'world-origin' && cm !== 'custom')
      return false;
  }
  return true;
}

function validateLinearPatternFeature(raw: Record<string, unknown>): void {
  const validBody = isNonEmptyString(raw.bodyId);
  const validDir = isValidPatternDirection(raw.direction);
  const validCount =
    typeof raw.count === 'number' &&
    Number.isInteger(raw.count) &&
    raw.count >= 2 &&
    raw.count <= 200;
  const validMode = raw.distanceMode === 'spacing' || raw.distanceMode === 'total';
  const validDist = isPositiveFinite(raw.distanceMm);
  const validResult = raw.result === 'join' || raw.result === 'new-bodies';
  if (
    !validBody ||
    !validDir ||
    !validCount ||
    !validMode ||
    !validDist ||
    !validResult ||
    !validateLinearPatternExtras(raw)
  ) {
    throw new ImportSafetyError(
      'corrupt',
      'The project document contains an invalid linear pattern feature.',
    );
  }
}

function validateComponentFeatures(document: ProjectDocument): void {
  for (const node of Object.values(document.nodes)) {
    if (!isRecord(node) || node.kind !== 'component') continue;
    if (!Array.isArray(node.features)) {
      throw new ImportSafetyError('corrupt', 'Component features must be an array.');
    }
    for (const feature of node.features) {
      if (
        !isRecord(feature) ||
        typeof feature.id !== 'string' ||
        typeof feature.kind !== 'string'
      ) {
        throw new ImportSafetyError('corrupt', 'A timeline feature is malformed.');
      }
      if (feature.kind === 'boolean') {
        validateBooleanFeature(feature);
      } else if (feature.kind === 'split') {
        validateSplitFeature(feature);
      } else if (feature.kind === 'fillet') {
        validateFilletFeature(feature);
      } else if (feature.kind === 'linear-pattern') {
        validateLinearPatternFeature(feature);
      } else {
        validateSolidExtraFeature(feature);
      }
    }
  }
}

function parseManifest(json: string): Omit<ProjectArchive, 'attachments'> {
  let raw: unknown;
  try {
    raw = JSON.parse(json) as unknown;
  } catch {
    throw new ImportSafetyError('corrupt', 'The project file is not valid JSON.');
  }
  if (!isRecord(raw) || raw.format !== PROJECT_ARCHIVE_FORMAT || !isRecord(raw.document)) {
    throw new ImportSafetyError('corrupt', 'The file is not a 3DAnywhere project.');
  }
  const document = raw.document as unknown as ProjectDocument;
  if (
    typeof document.schemaVersion !== 'number' ||
    typeof document.id !== 'string' ||
    typeof document.name !== 'string' ||
    !isRecord(document.nodes) ||
    typeof document.rootAssemblyId !== 'string' ||
    typeof document.activeComponentId !== 'string'
  ) {
    throw new ImportSafetyError('corrupt', 'The project document is missing required fields.');
  }
  validateComponentFeatures(document);
  const schemaVersion =
    typeof raw.schemaVersion === 'number' ? raw.schemaVersion : document.schemaVersion;
  const appVersion = typeof raw.appVersion === 'string' ? raw.appVersion : DEFAULT_APP_VERSION;
  const savedAt = typeof raw.savedAt === 'number' ? raw.savedAt : 0;
  const migrated = migrateDocument({ ...document, schemaVersion: document.schemaVersion });
  try {
    validateDocumentNodes(migrated);
  } catch (error) {
    throw new ImportSafetyError(
      'corrupt',
      error instanceof Error ? error.message : 'The project document contains invalid nodes.',
    );
  }
  validateDocumentFeatures(migrated);
  validateCamProjectData((migrated as { cam?: unknown }).cam);
  validateMotionProjectData((migrated as { motion?: unknown }).motion);
  validateMaterialsData((migrated as { bodyStyles?: unknown }).bodyStyles);
  validateParametricObjects((migrated as { parametricObjects?: unknown }).parametricObjects);
  validateBlueprints((migrated as { blueprints?: unknown }).blueprints);
  return {
    format: PROJECT_ARCHIVE_FORMAT,
    schemaVersion,
    appVersion,
    savedAt,
    document: migrated,
    workspace: document.schemaVersion >= 2 ? parseWorkspace(raw.workspace) : null,
  };
}

/** Packs a project document and optional import attachments into a `.3da` zip. */
export function packProjectArchive(input: PackProjectArchiveInput): Uint8Array {
  const savedAt = input.savedAt ?? Date.now();
  const appVersion = input.appVersion ?? DEFAULT_APP_VERSION;
  const manifest = {
    format: PROJECT_ARCHIVE_FORMAT,
    schemaVersion: input.document.schemaVersion,
    appVersion,
    savedAt,
    document: input.document,
    ...(input.workspace ? { workspace: withoutSessionOnlyFields(input.workspace) } : {}),
  };
  const files: Record<string, Uint8Array> = {
    'project.json': strToU8(`${JSON.stringify(manifest, null, 2)}\n`),
  };
  if (input.attachments) {
    for (const [path, bytes] of Object.entries(input.attachments)) {
      const name = path.replaceAll('\\', '/');
      assertSafeZipPath(name);
      files[name] = bytes;
    }
  }
  return zipSync(files);
}

/** Unpacks and migrates a `.3da` zip, applying the same safety caps as CAD imports. */
export function unpackProjectArchive(bytes: Uint8Array): ProjectArchive {
  assertInputSize(bytes, 'project', PROJECT_WITH_IMAGES_MAX_INPUT_BYTES);
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes);
  } catch {
    throw new ImportSafetyError('corrupt', 'The project archive could not be read.');
  }
  let unzipped = 0;
  let hasImages = false;
  const attachments: Record<string, Uint8Array> = {};
  let manifestJson: string | null = null;
  for (const [path, data] of Object.entries(files)) {
    const name = path.replaceAll('\\', '/');
    assertSafeZipPath(name);
    unzipped += data.byteLength;
    assertUnzippedBudget(
      bytes.byteLength,
      unzipped,
      'project',
      PROJECT_WITH_IMAGES_MAX_UNZIPPED_BYTES,
    );
    if (name === 'project.json' || name.endsWith('/project.json')) {
      manifestJson = strFromU8(data);
    } else if (name.startsWith('imports/')) {
      attachments[name] = data;
    } else if (
      name.startsWith('images/') ||
      name.startsWith('scans/') ||
      name.startsWith('meshes/')
    ) {
      hasImages = true;
      attachments[name] = data;
    }
  }
  if (!hasImages) {
    assertInputSize(bytes, 'project', IMPORT_MAX_INPUT_BYTES);
    assertUnzippedBudget(bytes.byteLength, unzipped, 'project', IMPORT_MAX_UNZIPPED_BYTES);
  }
  if (manifestJson === null) {
    throw new ImportSafetyError('corrupt', 'The project archive has no project.json.');
  }
  const archive = parseManifest(manifestJson);
  return { ...archive, attachments };
}
