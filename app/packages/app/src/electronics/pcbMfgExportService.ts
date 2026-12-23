import type { ElectronicsProjectData } from '@3da/core';
import {
  generateGerberAndExcellonFiles,
  packManufacturingZip,
} from '../../../features/electronics-mode/src/model/gerberExcellonExport';
import {
  generateOdbPlusPlusFiles,
  packOdbPlusPlusZip,
} from '../../../features/electronics-mode/src/model/odbPlusPlusExport';
import {
  exportAssemblySvgDrawing,
  exportBoardSvgDrawing,
  exportBomCsv,
  exportCplCsv,
  exportManufacturingPdf,
  exportSchematicSvgDrawing,
} from '../../../features/electronics-mode/src/model/mfgBomCplDrawings';
import { downloadFile } from '@3da/io';

function safeStem(name: string): string {
  return name.trim().replace(/[^a-zA-Z0-9_-]/g, '-') || 'board';
}

function downloadBytes(bytes: Uint8Array, fileName: string, mime: string): void {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  downloadFile(new File([copy], fileName, { type: mime }));
}

function downloadText(text: string, fileName: string, mime: string): void {
  downloadFile(new File([text], fileName, { type: mime }));
}

/** Exports Gerber RS-274X + split PTH/NPTH Excellon files packed into one `.zip` via `fflate`. */
export function exportGerberExcellonZipFile(
  data: ElectronicsProjectData,
  projectName: string,
): { readonly fileName: string; readonly fileCount: number; readonly bytes: number } {
  const stem = safeStem(projectName);
  const files = generateGerberAndExcellonFiles(data, stem);
  const zipBytes = packManufacturingZip(files);
  const fileName = `${stem}-gerbers.zip`;
  downloadBytes(zipBytes, fileName, 'application/zip');
  return { fileName, fileCount: files.length, bytes: zipBytes.byteLength };
}

/** Exports grouped CSV BOM honoring the active assembly variant. */
export function exportBomCsvFile(
  data: ElectronicsProjectData,
  projectName: string,
  variantId?: string,
): string {
  const fileName = `${safeStem(projectName)}-BOM.csv`;
  downloadText(exportBomCsv(data, variantId), fileName, 'text/csv;charset=utf-8');
  return fileName;
}

/** Exports Pick-and-Place CPL CSV for top or bottom SMT placement. */
export function exportCplCsvFile(
  data: ElectronicsProjectData,
  projectName: string,
  side: 'top' | 'bottom',
  variantId?: string,
): string {
  const fileName = `${safeStem(projectName)}-CPL-${side}.csv`;
  downloadText(exportCplCsv(data, side, variantId), fileName, 'text/csv;charset=utf-8');
  return fileName;
}

/** Exports standalone SVG schematic, board, and assembly drawings. */
export function exportDrawingsSvgFiles(
  data: ElectronicsProjectData,
  projectName: string,
  variantId?: string,
): readonly string[] {
  const stem = safeStem(projectName);
  const names = [`${stem}-schematic.svg`, `${stem}-board.svg`, `${stem}-assembly.svg`] as const;
  downloadText(exportSchematicSvgDrawing(data), names[0], 'image/svg+xml;charset=utf-8');
  downloadText(exportBoardSvgDrawing(data), names[1], 'image/svg+xml;charset=utf-8');
  downloadText(exportAssemblySvgDrawing(data, variantId), names[2], 'image/svg+xml;charset=utf-8');
  return names;
}

/** Exports a 3-page vector PDF (`%PDF-1.4`) covering schematic, board, and assembly/BOM. */
export function exportDrawingsPdfFile(
  data: ElectronicsProjectData,
  projectName: string,
  variantId?: string,
): string {
  const fileName = `${safeStem(projectName)}-drawings.pdf`;
  downloadBytes(exportManufacturingPdf(data, variantId), fileName, 'application/pdf');
  return fileName;
}

/** Exports an ODB++ v8 manufacturing package bundled as one `.zip` archive via `fflate`. */
export function exportOdbPlusPlusZipFile(
  data: ElectronicsProjectData,
  projectName: string,
): { readonly fileName: string; readonly fileCount: number; readonly bytes: number } {
  const stem = safeStem(projectName);
  const files = generateOdbPlusPlusFiles(data, stem);
  const zipBytes = packOdbPlusPlusZip(data, stem);
  const fileName = `${stem}-odb++.zip`;
  downloadBytes(zipBytes, fileName, 'application/zip');
  return { fileName, fileCount: files.length, bytes: zipBytes.byteLength };
}
