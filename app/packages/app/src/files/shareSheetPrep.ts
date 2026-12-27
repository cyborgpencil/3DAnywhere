import type { ProjectDocument } from '@3da/core';
import {
  isChromiumWebSharePermittedFile,
  wrapFileAsTextPlain,
  type ShareExportResult,
} from '@3da/io';
import type { ShareSheetTarget } from '@3da/ui';
import type { AppRuntime } from '../runtime';
import { getLoadedFileTransfer, loadFileTransfer } from './fileTransferLoader';
import { getLoadedSvgFeature, loadSvgFeature } from './svgLoader';

export type SvgShareBridge = {
  readonly shareQuickSvg: (options?: {
    readonly suppressUnavailableToast?: boolean | undefined;
  }) => Promise<ShareExportResult | 'empty'>;
  readonly downloadQuickSvg: () => Promise<boolean>;
  readonly saveQuickSvgToDrive: () => Promise<boolean>;
  readonly prepareQuickSvgFile?: (() => File | null) | undefined;
};

export type PreparedShareEntry = {
  readonly key: string;
  readonly doc: ProjectDocument;
  readonly target: ShareSheetTarget;
  readonly file: File;
  readonly txtFile: File | null;
  readonly laidFlat: boolean;
};

export type PreparedShareRef = { current: PreparedShareEntry | null };

export function isMeshShareFormat(
  target: ShareSheetTarget,
): target is 'stl' | '3mf' | 'obj' | 'glb' {
  return target === 'stl' || target === '3mf' || target === 'obj' || target === 'glb';
}

function effectiveLayFlat(target: ShareSheetTarget, layFlatExport: boolean): boolean {
  return (target === 'stl' || target === '3mf') && layFlatExport;
}

function buildPreparedShareKey(
  runtime: AppRuntime,
  target: ShareSheetTarget,
  layFlatExport: boolean,
  preserveAssemblyExport: boolean,
  includeReferenceScans: boolean,
): string {
  const doc = runtime.store.getDocument();
  const meshes = runtime.model.rebuild
    .getMeshes()
    .map((view) => `${view.handleId}:${view.mesh.meshVersion ?? ''}`)
    .join(',');
  const flat = effectiveLayFlat(target, layFlatExport);
  return `${target}|${doc.id}|${doc.name}|${flat ? '1' : '0'}|${preserveAssemblyExport ? '1' : '0'}|${includeReferenceScans ? '1' : '0'}|${meshes}`;
}

function makePreparedShareEntry(
  runtime: AppRuntime,
  target: ShareSheetTarget,
  file: File,
  layFlatExport: boolean,
  preserveAssemblyExport: boolean,
  includeReferenceScans: boolean,
): PreparedShareEntry {
  const txtFile = isChromiumWebSharePermittedFile(file) ? null : wrapFileAsTextPlain(file);
  return {
    key: buildPreparedShareKey(
      runtime,
      target,
      layFlatExport,
      preserveAssemblyExport,
      includeReferenceScans,
    ),
    doc: runtime.store.getDocument(),
    target,
    file,
    txtFile,
    laidFlat: effectiveLayFlat(target, layFlatExport),
  };
}

/** Preloads transfer/SVG chunks and pre-builds the active Share target File plus its .txt wrap. */
export async function prepareShareSheetPayload(args: {
  readonly runtime: AppRuntime;
  readonly target: ShareSheetTarget;
  readonly layFlatExport: boolean;
  readonly preserveAssemblyExport: boolean;
  readonly includeReferenceScans?: boolean | undefined;
  readonly svgShareBridgeRef?: { readonly current: SvgShareBridge | undefined } | undefined;
  readonly preparedShareRef: PreparedShareRef;
  readonly isActive?: (() => boolean) | undefined;
}): Promise<PreparedShareEntry | null> {
  const { runtime, target, layFlatExport, preserveAssemblyExport, preparedShareRef } = args;
  const includeReferenceScans = args.includeReferenceScans ?? false;
  const active = args.isActive ?? (() => true);
  const transferPromise = loadFileTransfer().catch(() => null);
  const svgPromise = loadSvgFeature().catch(() => null);

  let file: File | null;
  if (target === 'svg') {
    await svgPromise;
    if (!active()) return null;
    file = args.svgShareBridgeRef?.current?.prepareQuickSvgFile?.() ?? null;
  } else {
    const mod = await transferPromise;
    if (!active() || !mod) return null;
    if (isMeshShareFormat(target)) {
      file = mod.buildMeshExport(runtime, target, {
        layFlat: effectiveLayFlat(target, layFlatExport),
        preserveAssembly: preserveAssemblyExport,
      });
    } else if (target === 'step') {
      file = mod.getCachedStepExport(runtime) ?? (await mod.buildStepExport(runtime));
    } else {
      file = mod.buildProjectArchive(runtime, { includeReferenceScans });
    }
  }

  if (!active()) return null;
  if (!file) {
    preparedShareRef.current = null;
    return null;
  }
  const entry = makePreparedShareEntry(
    runtime,
    target,
    file,
    layFlatExport,
    preserveAssemblyExport,
    includeReferenceScans,
  );
  preparedShareRef.current = entry;
  return entry;
}

/** Returns a cached or synchronously built Share target File when its chunk is already loaded. */
export function resolveSyncPreparedShare(args: {
  readonly runtime: AppRuntime;
  readonly target: ShareSheetTarget;
  readonly layFlatExport: boolean;
  readonly preserveAssemblyExport: boolean;
  readonly includeReferenceScans?: boolean | undefined;
  readonly svgShareBridgeRef?: { readonly current: SvgShareBridge | undefined } | undefined;
  readonly preparedShareRef?: PreparedShareRef | undefined;
}): PreparedShareEntry | null {
  const { runtime, target, layFlatExport, preserveAssemblyExport } = args;
  const includeReferenceScans = args.includeReferenceScans ?? false;
  const expectedKey = buildPreparedShareKey(
    runtime,
    target,
    layFlatExport,
    preserveAssemblyExport,
    includeReferenceScans,
  );
  const currentDoc = runtime.store.getDocument();
  const cached = args.preparedShareRef?.current;
  if (cached && cached.key === expectedKey && cached.doc === currentDoc) {
    return cached;
  }

  let file: File | null;
  if (target === 'svg') {
    if (!getLoadedSvgFeature()) return null;
    file = args.svgShareBridgeRef?.current?.prepareQuickSvgFile?.() ?? null;
  } else {
    const mod = getLoadedFileTransfer();
    if (!mod) return null;
    if (isMeshShareFormat(target)) {
      file = mod.buildMeshExport(runtime, target, {
        layFlat: effectiveLayFlat(target, layFlatExport),
        preserveAssembly: preserveAssemblyExport,
      });
    } else if (target === 'step') {
      file = mod.getCachedStepExport(runtime);
    } else {
      file = mod.buildProjectArchive(runtime, { includeReferenceScans });
    }
  }

  if (!file) return null;
  const entry = makePreparedShareEntry(
    runtime,
    target,
    file,
    layFlatExport,
    preserveAssemblyExport,
    includeReferenceScans,
  );
  if (args.preparedShareRef) args.preparedShareRef.current = entry;
  return entry;
}
