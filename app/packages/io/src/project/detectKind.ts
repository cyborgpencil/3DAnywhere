import { sniffImageMime } from '../images/imageSafety';
import { ImportSafetyError } from '../safety/caps';

export type ImportFileKind = '3da' | 'stl' | '3mf' | 'step' | 'image';

function hasPrefix(bytes: Uint8Array, text: string): boolean {
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, Math.min(bytes.byteLength, 80)));
  return head.trimStart().toUpperCase().startsWith(text);
}

/** Detects a project or CAD file from its name, then from the first bytes. */
export function detectImportKind(fileName: string, bytes: Uint8Array): ImportFileKind {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.3da')) {
    return '3da';
  }
  if (lower.endsWith('.stl')) {
    return 'stl';
  }
  if (lower.endsWith('.3mf')) {
    return '3mf';
  }
  if (lower.endsWith('.step') || lower.endsWith('.stp')) {
    return 'step';
  }
  if (
    lower.endsWith('.png') ||
    lower.endsWith('.jpg') ||
    lower.endsWith('.jpeg') ||
    lower.endsWith('.webp') ||
    sniffImageMime(bytes) !== null
  ) {
    return 'image';
  }
  if (bytes.length >= 2 && bytes[0] === 0x50 && bytes[1] === 0x4b) {
    const asText = new TextDecoder('latin1').decode(bytes);
    if (asText.includes('project.json')) {
      return '3da';
    }
    return '3mf';
  }
  if (hasPrefix(bytes, 'SOLID') || (bytes.length >= 84 && !hasPrefix(bytes, 'ISO-'))) {
    if (hasPrefix(bytes, 'ISO-') || hasPrefix(bytes, 'STEP')) {
      return 'step';
    }
    return 'stl';
  }
  if (hasPrefix(bytes, 'ISO-') || hasPrefix(bytes, 'STEP')) {
    return 'step';
  }
  throw new ImportSafetyError('unsupported', `Cannot determine the type of "${fileName}".`);
}

/** Builds a download-safe file name from a project or body name and an extension. */
export function fileNameWithExtension(name: string, extension: string): string {
  const stem = name.replace(/[<>:"/\\\\|?*]+/g, ' ').trim() || 'Untitled';
  const suffix = extension.startsWith('.') ? extension : `.${extension}`;
  return stem.toLowerCase().endsWith(suffix.toLowerCase()) ? stem : `${stem}${suffix}`;
}
