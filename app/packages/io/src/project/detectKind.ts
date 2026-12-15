import { sniffImageMime } from '../images/imageSafety';
import { ImportSafetyError } from '../safety/caps';
import { detectThreeMfUnit } from '../threemf/threeMfCodec';

export type ImportFileKind =
  '3da' | 'stl' | '3mf' | 'step' | 'iges' | 'obj' | 'ply' | 'gltf' | 'glb' | 'image';

export type Import3dKind = 'stl' | '3mf' | 'step' | 'iges' | 'obj' | 'ply' | 'gltf' | 'glb';
export type ImportUnit = 'mm' | 'cm' | 'm' | 'in' | 'ft';

export const IMPORT_UNIT_TO_MM: Readonly<Record<ImportUnit, number>> = {
  mm: 1,
  cm: 10,
  m: 1000,
  in: 25.4,
  ft: 304.8,
};

export type Import3dInspection = {
  readonly kind: Import3dKind;
  readonly formatLabel: string;
  readonly targetKind: 'solid' | 'mesh';
  readonly detectedUnit: ImportUnit | null;
  readonly byteLength: number;
};

const FORMAT_LABELS: Readonly<Record<Import3dKind, string>> = {
  stl: 'STL Mesh',
  '3mf': '3MF Mesh',
  step: 'STEP Solid',
  iges: 'IGES Solid',
  obj: 'OBJ Mesh',
  ply: 'PLY Mesh',
  gltf: 'glTF Mesh',
  glb: 'GLB Mesh',
};

const KNOWN_EXTENSIONS: ReadonlyArray<readonly [string, ImportFileKind]> = [
  ['.3da', '3da'],
  ['.stl', 'stl'],
  ['.3mf', '3mf'],
  ['.step', 'step'],
  ['.stp', 'step'],
  ['.iges', 'iges'],
  ['.igs', 'iges'],
  ['.obj', 'obj'],
  ['.ply', 'ply'],
  ['.gltf', 'gltf'],
  ['.glb', 'glb'],
  ['.png', 'image'],
  ['.jpg', 'image'],
  ['.jpeg', 'image'],
  ['.webp', 'image'],
];

function hasPrefix(bytes: Uint8Array, text: string): boolean {
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, Math.min(bytes.byteLength, 128)));
  return head.trimStart().toUpperCase().startsWith(text);
}

function looksLikeIges(bytes: Uint8Array): boolean {
  const text = new TextDecoder('latin1').decode(bytes.subarray(0, Math.min(bytes.byteLength, 512)));
  const firstLine = text.split(/\r?\n/)[0] ?? '';
  return firstLine.length >= 73 && (firstLine[72] === 'S' || firstLine[72] === 'G');
}

function looksLikeObj(bytes: Uint8Array): boolean {
  const head = new TextDecoder('latin1').decode(
    bytes.subarray(0, Math.min(bytes.byteLength, 1024)),
  );
  return /^(?:#.*|\s*mtllib\s+|\s*o\s+|\s*v\s+[-+.\d])/m.test(head) && /^\s*v\s+/m.test(head);
}

function looksLikeGltfJson(bytes: Uint8Array): boolean {
  const head = new TextDecoder('latin1').decode(
    bytes.subarray(0, Math.min(bytes.byteLength, 2048)),
  );
  const trimmed = head.trimStart();
  return trimmed.startsWith('{') && /"asset"\s*:/.test(head);
}

function looksLikeBinaryStl(bytes: Uint8Array): boolean {
  if (bytes.byteLength < 84) return false;
  const triCount = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(
    80,
    true,
  );
  return 84 + triCount * 50 === bytes.byteLength;
}

function detectExtensionKind(fileName: string): ImportFileKind | null {
  const lower = fileName.toLowerCase();
  for (const [ext, kind] of KNOWN_EXTENSIONS) {
    if (lower.endsWith(ext)) return kind;
  }
  return null;
}

function hasUnknownExplicitExtension(fileName: string): boolean {
  const dot = fileName.lastIndexOf('.');
  return dot > 0 && dot < fileName.length - 1 && detectExtensionKind(fileName) === null;
}

/** Detects a project or CAD file from its name, then from magic bytes / header. */
export function detectImportKind(fileName: string, bytes: Uint8Array): ImportFileKind {
  const byExt = detectExtensionKind(fileName);
  if (byExt !== null) return byExt;
  if (sniffImageMime(bytes) !== null) return 'image';
  if (hasUnknownExplicitExtension(fileName)) {
    throw new ImportSafetyError('unsupported', `Unsupported file format for "${fileName}".`);
  }
  if (
    bytes.length >= 4 &&
    bytes[0] === 0x67 &&
    bytes[1] === 0x6c &&
    bytes[2] === 0x54 &&
    bytes[3] === 0x46
  ) {
    return 'glb';
  }
  if (bytes.length >= 2 && bytes[0] === 0x50 && bytes[1] === 0x4b) {
    const asText = new TextDecoder('latin1').decode(bytes);
    return asText.includes('project.json') ? '3da' : '3mf';
  }
  if (hasPrefix(bytes, 'PLY')) return 'ply';
  if (hasPrefix(bytes, 'ISO-') || hasPrefix(bytes, 'STEP')) return 'step';
  if (looksLikeIges(bytes)) return 'iges';
  if (looksLikeGltfJson(bytes)) return 'gltf';
  if (looksLikeObj(bytes)) return 'obj';
  if (hasPrefix(bytes, 'SOLID') || looksLikeBinaryStl(bytes)) return 'stl';
  throw new ImportSafetyError('unsupported', `Cannot determine the type of "${fileName}".`);
}

function detectStepUnit(bytes: Uint8Array): ImportUnit | null {
  const head = new TextDecoder('latin1').decode(
    bytes.subarray(0, Math.min(bytes.byteLength, 32768)),
  );
  if (/CONVERSION_BASED_UNIT\s*\(\s*'INCH'/i.test(head)) return 'in';
  if (/CONVERSION_BASED_UNIT\s*\(\s*'FOOT'/i.test(head)) return 'ft';
  if (/SI_UNIT\s*\(\s*\.MILLI\.\s*,\s*\.METRE\.\s*\)/i.test(head)) return 'mm';
  if (/SI_UNIT\s*\(\s*\.CENTI\.\s*,\s*\.METRE\.\s*\)/i.test(head)) return 'cm';
  if (/SI_UNIT\s*\(\s*\$\s*,\s*\.METRE\.\s*\)/i.test(head)) return 'm';
  return null;
}

function detectIgesUnit(bytes: Uint8Array): ImportUnit | null {
  const head = new TextDecoder('latin1').decode(
    bytes.subarray(0, Math.min(bytes.byteLength, 8192)),
  );
  const globalLines: string[] = [];
  for (const line of head.split(/\r?\n/)) {
    if (line.length >= 73 && line[72] === 'G') globalLines.push(line.slice(0, 72).trimEnd());
  }
  if (globalLines.length === 0) return null;
  const joined = globalLines.join('');
  const parts = joined.split(',');
  const flag = Number.parseInt((parts[13] ?? '').replace(/\D+/g, ''), 10);
  if (flag === 1) return 'in';
  if (flag === 2) return 'mm';
  if (flag === 4) return 'ft';
  if (flag === 6) return 'm';
  if (flag === 10) return 'cm';
  return null;
}

/** Validates that a staged file is a supported 3D import format and inspects metadata. */
export function inspectImport3dHeader(fileName: string, bytes: Uint8Array): Import3dInspection {
  if (bytes.byteLength === 0) {
    throw new ImportSafetyError('corrupt', `File "${fileName}" is empty.`);
  }
  const kind = detectImportKind(fileName, bytes);
  if (kind === '3da' || kind === 'image') {
    throw new ImportSafetyError(
      'unsupported',
      `"${fileName}" is a ${kind === '3da' ? 'project archive (.3da)' : '2D image'}, not a 3D model.`,
    );
  }
  let detectedUnit: ImportUnit | null = null;
  if (kind === '3mf') detectedUnit = detectThreeMfUnit(bytes);
  else if (kind === 'step') detectedUnit = detectStepUnit(bytes);
  else if (kind === 'iges') detectedUnit = detectIgesUnit(bytes);
  return {
    kind,
    formatLabel: FORMAT_LABELS[kind],
    targetKind: kind === 'step' || kind === 'iges' ? 'solid' : 'mesh',
    detectedUnit,
    byteLength: bytes.byteLength,
  };
}

/** Builds a download-safe file name from a project or body name and an extension. */
export function fileNameWithExtension(name: string, extension: string): string {
  const stem = name.replace(/[<>:"/\\\\|?*]+/g, ' ').trim() || 'Untitled';
  const suffix = extension.startsWith('.') ? extension : `.${extension}`;
  return stem.toLowerCase().endsWith(suffix.toLowerCase()) ? stem : `${stem}${suffix}`;
}
