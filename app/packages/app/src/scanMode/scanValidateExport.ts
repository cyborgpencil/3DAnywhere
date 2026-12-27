import { getScanNodes, type ProjectDocument } from '@3da/core';
import {
  downloadFile,
  fileNameWithExtension,
  layFlatForPrint,
  meshFromTessellation,
  writeBinaryStl,
  writeThreeMf,
  type LayFlatInput,
} from '@3da/io';
import type { ScanExportOptions } from '../../../features/scan-mode/src/scanValidationTypes';
import { transformPositionsByScan } from '../../../features/scan-mode/src/scanAlignment';
import { openCustomShareSheet, prepareCustomShareFile } from '../files/exportShareService';
import { exportStepFile } from '../files/fileTransfer';
import { collectVisibleMeshOnlyBodyNames } from '../files/stepExport';
import type { ShowToast } from '../files/projectFileActions';
import type { AppRuntime } from '../runtime';
import { getScanRecordForNode } from './scanRegistry';
import { listFinishedPartCheckSources } from './scanValidateBridge';

const MM_PER_INCH = 25.4;

function scalePositions(pos: Float32Array, factor: number): Float32Array {
  if (Math.abs(factor - 1) < 1e-6) return pos;
  const out = new Float32Array(pos.length);
  for (let i = 0; i < pos.length; i += 1) out[i] = (pos[i] ?? 0) * factor;
  return out;
}

function collectExportItems(
  runtime: AppRuntime,
  doc: ProjectDocument,
  opts: ScanExportOptions,
): LayFlatInput[] {
  const scale = opts.units === 'in' ? 1 / MM_PER_INCH : 1;
  const styles = doc.bodyStyles;
  const items: LayFlatInput[] = [];
  for (const src of listFinishedPartCheckSources(runtime, doc)) {
    const rawId = src.id.replace(/^(brep|imp|mesh):/, '');
    items.push({
      name: src.name,
      colorHex: styles?.[rawId]?.colorHex,
      mesh: meshFromTessellation(scalePositions(src.mesh.positions, scale), src.mesh.indices),
    });
  }
  if (!opts.finishedPartOnly) {
    for (const scan of getScanNodes(doc)) {
      if (!scan.visible) continue;
      const rec = getScanRecordForNode(scan);
      if (!rec?.cloud.mesh || rec.cloud.mesh.indices.length < 3) continue;
      const worldPos = transformPositionsByScan(rec.cloud.mesh.positions, scan.transform);
      items.push({
        name: scan.name,
        colorHex: scan.colorHex,
        mesh: meshFromTessellation(scalePositions(worldPos, scale), rec.cloud.mesh.indices),
      });
    }
  }
  return items;
}

/**
 * Exports or shares finished part geometry from Scan Mode (F6.4).
 * Defaults to finished-part-only (scans excluded) and lay-flat ON for print exports.
 * Refuses/warns honestly when a mesh-only part is requested as smooth CAD STEP.
 */
export async function exportFinishedPartFromScan(
  runtime: AppRuntime,
  showToast: ShowToast,
  opts: ScanExportOptions,
  mode: 'download' | 'share',
): Promise<'exported' | 'shared' | 'blocked-mesh-only' | 'empty' | 'unavailable'> {
  const doc = runtime.store.getDocument();
  if (opts.format === 'step') {
    const sources = listFinishedPartCheckSources(runtime, doc);
    const hasBrep = sources.some((s) => s.kind === 'brep');
    const meshNames = collectVisibleMeshOnlyBodyNames(doc);
    if (!hasBrep && sources.some((s) => s.kind === 'mesh-body' || s.kind === 'imported-mesh')) {
      showToast(
        'Mesh-only part cannot export as smooth CAD STEP. Export STL or 3MF instead.',
        'warn',
      );
      return 'blocked-mesh-only';
    }
    if (!hasBrep && meshNames.length === 0) {
      showToast('No finished solid body to export as STEP.', 'warn');
      return 'empty';
    }
    await exportStepFile(runtime, showToast, { share: mode === 'share' });
    return mode === 'share' ? 'shared' : 'exported';
  }
  const items = collectExportItems(runtime, doc, opts);
  if (items.length === 0) {
    showToast('No finished part bodies to export yet.', 'warn');
    return 'empty';
  }
  const arranged = opts.layFlat
    ? layFlatForPrint(items, { preserveAssembly: false })
    : {
        meshes: items.map((i) => i.mesh),
        colorsHex: items.map((i) => i.colorHex),
      };
  const ext = opts.format === 'stl' ? '.stl' : '.3mf';
  const fileName = fileNameWithExtension(doc.name, ext);
  const bytes =
    opts.format === 'stl'
      ? writeBinaryStl(arranged.meshes, '3danywhere')
      : writeThreeMf(
          arranged.meshes,
          'Part',
          arranged.colorsHex,
          opts.units === 'in' ? 'inch' : 'millimeter',
        );
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const mime = opts.format === 'stl' ? 'model/stl' : 'model/3mf';
  const file = new File([copy], fileName, { type: mime });
  const layoutTag = opts.layFlat ? 'lay-flat' : 'assembly';
  const scopeTag = opts.finishedPartOnly ? 'part only' : '+scans';
  if (mode === 'share') {
    openCustomShareSheet(
      prepareCustomShareFile({
        file,
        projectName: doc.name || 'Untitled',
        itemLabel: fileName,
        laidFlat: opts.layFlat,
      }),
    );
    return 'shared';
  }
  downloadFile(file);
  showToast(`Exported ${fileName} (${opts.units}, ${opts.resolution}, ${layoutTag}, ${scopeTag})`);
  return 'exported';
}
