/** Import-safety caps and checks for untrusted STL, 3MF, STEP, and `.3da` files. */

export const IMPORT_MAX_INPUT_BYTES = 50 * 1024 * 1024;
export const PROJECT_WITH_IMAGES_MAX_INPUT_BYTES = 150 * 1024 * 1024;
export const IMPORT_MAX_UNZIPPED_BYTES = 200 * 1024 * 1024;
export const PROJECT_WITH_IMAGES_MAX_UNZIPPED_BYTES = 300 * 1024 * 1024;
export const IMPORT_MAX_COMPRESSION_RATIO = 20;
export const IMPORT_MAX_TRIANGLES = 2_000_000;
export const IMPORT_MAX_3MF_NESTING = 16;
export const IMPORT_TIMEOUT_MS = 30_000;

export type ImportSafetyCode =
  | 'too-large'
  | 'zip-bomb'
  | 'path'
  | 'xxe'
  | 'triangles'
  | 'nesting'
  | 'timeout'
  | 'corrupt'
  | 'unsupported';

/** Error thrown when an imported file fails a safety cap or well-formedness check. */
export class ImportSafetyError extends Error {
  readonly code: ImportSafetyCode;

  constructor(code: ImportSafetyCode, message: string) {
    super(message);
    this.name = 'ImportSafetyError';
    this.code = code;
  }
}

/** Rejects an input buffer that exceeds the raw file-size cap. */
export function assertInputSize(
  bytes: Uint8Array,
  label = 'file',
  maxBytes: number = IMPORT_MAX_INPUT_BYTES,
): void {
  if (bytes.byteLength > maxBytes) {
    throw new ImportSafetyError(
      'too-large',
      `The ${label} is larger than the ${String(maxBytes / (1024 * 1024))} MiB import limit.`,
    );
  }
}

/** Rejects zip entries that escape the archive root. */
export function assertSafeZipPath(path: string): void {
  const normalized = path.replaceAll('\\', '/');
  if (
    normalized.startsWith('/') ||
    normalized.startsWith('../') ||
    normalized.includes('/../') ||
    normalized.includes('..\\') ||
    normalized === '..' ||
    /^[a-zA-Z]:/.test(normalized)
  ) {
    throw new ImportSafetyError('path', `Zip path "${path}" is not allowed.`);
  }
}

/** Rejects XML that declares a DOCTYPE or entity (XXE / billion-laughs). */
export function assertSafeXml(xml: string): void {
  if (/<!DOCTYPE/i.test(xml) || /<!ENTITY/i.test(xml)) {
    throw new ImportSafetyError(
      'xxe',
      'XML doctype and external entities are not allowed in imported files.',
    );
  }
}

/** Rejects a decompressed payload that exceeds size or compression-ratio caps. */
export function assertUnzippedBudget(
  inputBytes: number,
  unzippedBytes: number,
  label = 'archive',
  maxUnzippedBytes: number = IMPORT_MAX_UNZIPPED_BYTES,
): void {
  if (unzippedBytes > maxUnzippedBytes) {
    throw new ImportSafetyError(
      'zip-bomb',
      `The ${label} unpacks to more than the ${String(maxUnzippedBytes / (1024 * 1024))} MiB limit.`,
    );
  }
  const ratio = unzippedBytes / Math.max(inputBytes, 1);
  if (ratio > IMPORT_MAX_COMPRESSION_RATIO) {
    throw new ImportSafetyError(
      'zip-bomb',
      `The ${label} compression ratio exceeds ${String(IMPORT_MAX_COMPRESSION_RATIO)}:1.`,
    );
  }
}

/** Rejects a mesh that has more triangles than the hard cap. */
export function assertTriangleCount(triangleCount: number): void {
  if (triangleCount > IMPORT_MAX_TRIANGLES) {
    throw new ImportSafetyError(
      'triangles',
      `The import has more than ${String(IMPORT_MAX_TRIANGLES)} triangles.`,
    );
  }
}

/** Runs an async import task and fails if it exceeds the timeout. */
export async function withImportTimeout<T>(
  work: () => Promise<T>,
  timeoutMs: number = IMPORT_TIMEOUT_MS,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new ImportSafetyError('timeout', 'The import timed out.'));
    }, timeoutMs);
  });
  try {
    return await Promise.race([work(), timeout]);
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}
