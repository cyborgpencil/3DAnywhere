import type { ElectronicsProjectData } from '@3da/core';
import { getLibraryPart, resolvePartFootprintId } from '../library';
import { resolveEffectivePartFields } from './gateAndPartOps';
import { buildPcb3dComponents } from './pcb3dModel';
import { computeWorldPads } from './ratsnest';

function csvCell(value: string): string {
  if (/[",\n\r]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}

function escXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function escPdf(value: string): string {
  return value
    .replace(/[^\x20-\x7e]/g, '?')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

export type BomRow = {
  readonly refDesList: readonly string[];
  readonly value: string;
  readonly footprint: string;
  readonly qty: number;
  readonly mpnLcsc: string;
  readonly dnp: boolean;
};

/** Computes grouped BOM rows respecting assembly variant overrides (excluding power symbols). */
export function buildBomRows(data: ElectronicsProjectData, variantId?: string): readonly BomRow[] {
  const seenDev = new Set<string>();
  const groups = new Map<
    string,
    { refDesList: string[]; value: string; footprint: string; mpnLcsc: string; dnp: boolean }
  >();
  for (const sheet of data.sheets) {
    for (const part of sheet.parts) {
      const lib = getLibraryPart(part.libraryPartId);
      if (part.powerSymbol || lib?.powerSymbol) continue;
      const devId = part.deviceGroupId ?? part.id;
      if (seenDev.has(devId)) continue;
      seenDev.add(devId);
      const eff = resolveEffectivePartFields(data, part, variantId);
      const fp = lib ? resolvePartFootprintId(part, lib) : '';
      const mpnLcsc = eff.attributes.LCSC
        ? `${eff.mpn || ''} ${eff.attributes.LCSC}`.trim()
        : eff.mpn;
      const key = `${eff.value}|${fp}|${mpnLcsc}|${eff.dnp ? '1' : '0'}`;
      const existing = groups.get(key);
      if (existing) {
        existing.refDesList.push(part.refDes);
      } else {
        groups.set(key, {
          refDesList: [part.refDes],
          value: eff.value,
          footprint: fp,
          mpnLcsc,
          dnp: eff.dnp,
        });
      }
    }
  }
  return [...groups.values()]
    .map((g) => {
      const sorted = [...g.refDesList].sort((a, b) =>
        a.localeCompare(b, undefined, { numeric: true }),
      );
      return { ...g, refDesList: sorted, qty: sorted.length };
    })
    .sort((a, b) =>
      (a.refDesList[0] ?? '').localeCompare(b.refDesList[0] ?? '', undefined, { numeric: true }),
    );
}

/** Exports grouped CSV BOM (`RefDes,Value,Footprint,Qty,MPN/LCSC,DNP`). */
export function exportBomCsv(data: ElectronicsProjectData, variantId?: string): string {
  const rows = buildBomRows(data, variantId);
  const lines = ['RefDes,Value,Footprint,Qty,MPN/LCSC,DNP'];
  for (const row of rows) {
    lines.push(
      [
        csvCell(row.refDesList.join(' ')),
        csvCell(row.value),
        csvCell(row.footprint),
        String(row.qty),
        csvCell(row.mpnLcsc),
        row.dnp ? 'DNP' : 'NO',
      ].join(','),
    );
  }
  return lines.join('\n');
}

/** Exports Pick-and-Place CPL CSV for either `'top'` or `'bottom'` mounted parts. */
export function exportCplCsv(
  data: ElectronicsProjectData,
  side: 'top' | 'bottom',
  variantId?: string,
): string {
  const lines = ['Designator,Val,Package,Mid X,Mid Y,Rotation,Layer'];
  const partById = new Map(
    data.sheets.flatMap((s) => s.parts.map((p) => [p.deviceGroupId ?? p.id, p] as const)),
  );
  const fps = [...data.pcb2d.footprints]
    .filter((f) => f.side === side)
    .sort((a, b) => a.refDes.localeCompare(b.refDes, undefined, { numeric: true }));
  for (const fp of fps) {
    const part = partById.get(fp.partId);
    if (!part) continue;
    const lib = getLibraryPart(part.libraryPartId);
    if (part.powerSymbol || lib?.powerSymbol) continue;
    const eff = resolveEffectivePartFields(data, part, variantId);
    if (eff.dnp) continue;
    lines.push(
      [
        csvCell(fp.refDes),
        csvCell(eff.value),
        csvCell(fp.footprintId),
        fp.xMm.toFixed(3),
        fp.yMm.toFixed(3),
        String(fp.rotationDeg),
        side === 'top' ? 'Top' : 'Bottom',
      ].join(','),
    );
  }
  return lines.join('\n');
}

function boardBounds(data: ElectronicsProjectData) {
  const pts = data.pcb2d.boardOutlineMm;
  const xs = pts.length > 0 ? pts.map((p) => p.xMm) : [0, 60];
  const ys = pts.length > 0 ? pts.map((p) => p.yMm) : [0, 40];
  return {
    minX: Math.min(...xs),
    maxX: Math.max(...xs),
    minY: Math.min(...ys),
    maxY: Math.max(...ys),
  };
}

/** Generates a standalone SVG schematic drawing for the active sheet. */
export function exportSchematicSvgDrawing(data: ElectronicsProjectData): string {
  const sheet = data.sheets.find((s) => s.id === data.activeSheetId) ?? data.sheets[0];
  const w = sheet?.widthMm ?? 210;
  const h = sheet?.heightMm ?? 148;
  const parts: string[] = [];
  for (const wire of sheet?.wires ?? []) {
    parts.push(
      `<line x1="${String(wire.x1Mm)}" y1="${String(wire.y1Mm)}" x2="${String(wire.x2Mm)}" y2="${String(wire.y2Mm)}" stroke="#167c80" stroke-width="0.6"/>`,
    );
  }
  for (const p of sheet?.parts ?? []) {
    parts.push(
      `<rect x="${(p.xMm - 4).toFixed(2)}" y="${(p.yMm - 2.5).toFixed(2)}" width="8" height="5" fill="#f8fafc" stroke="#111827" stroke-width="0.4"/>` +
        `<text x="${String(p.xMm)}" y="${(p.yMm - 3.4).toFixed(2)}" font-size="2.6" font-family="sans-serif" text-anchor="middle" fill="#111827">${escXml(p.refDes)}</text>`,
    );
  }
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${String(w)} ${String(h)}" width="${String(w)}mm" height="${String(h)}mm">` +
    `<rect x="0" y="0" width="${String(w)}" height="${String(h)}" fill="#ffffff"/>` +
    `<rect x="3" y="3" width="${String(w - 6)}" height="${String(h - 6)}" fill="none" stroke="#111827" stroke-width="0.6"/>` +
    `<text x="6" y="9" font-size="3.6" font-family="sans-serif" font-weight="bold" fill="#111827">Schematic: ${escXml(sheet?.name ?? 'Sheet 1')}</text>` +
    parts.join('') +
    `</svg>`
  );
}

/** Generates a standalone SVG 2D PCB board & drill drawing. */
export function exportBoardSvgDrawing(data: ElectronicsProjectData): string {
  const b = boardBounds(data);
  const pad = 6;
  const vbX = b.minX - pad;
  const vbY = b.minY - pad;
  const vbW = Math.max(10, b.maxX - b.minX + pad * 2);
  const vbH = Math.max(10, b.maxY - b.minY + pad * 2);
  const outlinePts = data.pcb2d.boardOutlineMm
    .map((p) => `${String(p.xMm)},${String(p.yMm)}`)
    .join(' ');
  const traces = data.pcb2d.traces
    .map(
      (t) =>
        `<line x1="${String(t.x1Mm)}" y1="${String(t.y1Mm)}" x2="${String(t.x2Mm)}" y2="${String(t.y2Mm)}" stroke="${t.layer === 'bottom' ? '#2563eb' : '#c2410c'}" stroke-width="${String(t.widthMm)}" stroke-linecap="round"/>`,
    )
    .join('');
  const pads = computeWorldPads(data)
    .map(
      (p) =>
        `<rect x="${(p.xMm - p.wMm / 2).toFixed(2)}" y="${(p.yMm - p.hMm / 2).toFixed(2)}" width="${p.wMm.toFixed(2)}" height="${p.hMm.toFixed(2)}" fill="#b45309" opacity="0.85"/>`,
    )
    .join('');
  const dowels = (data.pcb2d.flipDowels ?? [])
    .map(
      (d) =>
        `<circle cx="${String(d.xMm)}" cy="${String(d.yMm)}" r="${(d.drillMm / 2).toFixed(2)}" fill="#e5e7eb" stroke="#111827" stroke-width="0.3"/>` +
        `<text x="${String(d.xMm)}" y="${(d.yMm + d.drillMm / 2 + 2.2).toFixed(2)}" font-size="1.8" font-family="sans-serif" text-anchor="middle">${escXml(d.name)}</text>`,
    )
    .join('');
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${String(vbX)} ${String(vbY)} ${String(vbW)} ${String(vbH)}" width="${String(vbW)}mm" height="${String(vbH)}mm">` +
    `<rect x="${String(vbX)}" y="${String(vbY)}" width="${String(vbW)}" height="${String(vbH)}" fill="#ffffff"/>` +
    `<polygon points="${outlinePts}" fill="#f1f5f9" stroke="#111827" stroke-width="0.45"/>` +
    traces +
    pads +
    dowels +
    `</svg>`
  );
}

/** Generates a standalone SVG assembly drawing with component courtyards and RefDes labels. */
export function exportAssemblySvgDrawing(data: ElectronicsProjectData, variantId?: string): string {
  const b = boardBounds(data);
  const pad = 6;
  const vbX = b.minX - pad;
  const vbY = b.minY - pad;
  const vbW = Math.max(10, b.maxX - b.minX + pad * 2);
  const vbH = Math.max(10, b.maxY - b.minY + pad * 2);
  const outlinePts = data.pcb2d.boardOutlineMm
    .map((p) => `${String(p.xMm)},${String(p.yMm)}`)
    .join(' ');
  const activeBom = new Set(
    buildBomRows(data, variantId)
      .filter((r) => !r.dnp)
      .flatMap((r) => r.refDesList),
  );
  const comps = buildPcb3dComponents(data)
    .map((c) => {
      const dnp = !activeBom.has(c.refDes);
      return (
        `<rect x="${c.minMm.x.toFixed(2)}" y="${c.minMm.y.toFixed(2)}" width="${(c.maxMm.x - c.minMm.x).toFixed(2)}" height="${(c.maxMm.y - c.minMm.y).toFixed(2)}" fill="${dnp ? '#fee2e2' : '#e2e8f0'}" stroke="${dnp ? '#991b1b' : '#111827'}" stroke-width="0.3" ${dnp ? 'stroke-dasharray="1,1"' : ''}/>` +
        `<text x="${c.xMm.toFixed(2)}" y="${(c.yMm + 0.8).toFixed(2)}" font-size="2.1" font-family="sans-serif" text-anchor="middle" fill="#111827">${escXml(c.refDes)}${dnp ? '*' : ''}</text>`
      );
    })
    .join('');
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${String(vbX)} ${String(vbY)} ${String(vbW)} ${String(vbH)}" width="${String(vbW)}mm" height="${String(vbH)}mm">` +
    `<rect x="${String(vbX)}" y="${String(vbY)}" width="${String(vbW)}" height="${String(vbH)}" fill="#ffffff"/>` +
    `<polygon points="${outlinePts}" fill="#ffffff" stroke="#111827" stroke-width="0.5"/>` +
    comps +
    `</svg>`
  );
}

function buildPdfDoc(pageStreams: readonly string[]): Uint8Array {
  const objects: string[] = [];
  const addObj = (body: string): number => {
    objects.push(body);
    return objects.length;
  };
  const catalogId = addObj('');
  const pagesId = addObj('');
  const fontId = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  const pageIds: number[] = [];
  for (const stream of pageStreams) {
    const contentId = addObj(
      `<< /Length ${String(stream.length)} >>\nstream\n${stream}\nendstream`,
    );
    const pageId = addObj(
      `<< /Type /Page /Parent ${String(pagesId)} 0 R /MediaBox [0 0 842 595] ` +
        `/Resources << /Font << /F1 ${String(fontId)} 0 R >> >> /Contents ${String(contentId)} 0 R >>`,
    );
    pageIds.push(pageId);
  }
  objects[catalogId - 1] = `<< /Type /Catalog /Pages ${String(pagesId)} 0 R >>`;
  objects[pagesId - 1] =
    `<< /Type /Pages /Kids [${pageIds.map((id) => `${String(id)} 0 R`).join(' ')}] /Count ${String(pageIds.length)} >>`;

  const encoder = new TextEncoder();
  const chunks: string[] = ['%PDF-1.4\n'];
  const offsets: number[] = [0];
  let cursor = chunks[0]?.length ?? 0;
  objects.forEach((body, idx) => {
    offsets.push(cursor);
    const chunk = `${String(idx + 1)} 0 obj\n${body}\nendobj\n`;
    chunks.push(chunk);
    cursor += chunk.length;
  });
  const xrefStart = cursor;
  const xrefLines = [`xref\n0 ${String(objects.length + 1)}\n`, '0000000000 65535 f \n'];
  for (let i = 1; i < offsets.length; i += 1) {
    xrefLines.push(`${String(offsets[i] ?? 0).padStart(10, '0')} 00000 n \n`);
  }
  chunks.push(
    xrefLines.join(''),
    `trailer\n<< /Size ${String(objects.length + 1)} /Root ${String(catalogId)} 0 R >>\nstartxref\n${String(xrefStart)}\n%%EOF\n`,
  );
  return encoder.encode(chunks.join(''));
}

/** Generates a 3-page vector PDF (`%PDF-1.4`) containing Schematic, Board, and Assembly + BOM. */
export function exportManufacturingPdf(
  data: ElectronicsProjectData,
  variantId?: string,
): Uint8Array {
  const sheet = data.sheets.find((s) => s.id === data.activeSheetId) ?? data.sheets[0];
  const p1 = [
    'BT /F1 18 Tf 48 545 Td (3DAnywhere Electronics - Schematic Drawing) Tj ET',
    `BT /F1 11 Tf 48 522 Td (Sheet: ${escPdf(sheet?.name ?? 'Sheet 1')} | Parts: ${String(sheet?.parts.length ?? 0)} | Nets: ${String(data.nets.length)}) Tj ET`,
    '0.4 w 40 40 762 465 re S',
  ];
  for (const wire of sheet?.wires ?? []) {
    p1.push(
      `0.8 w ${(55 + wire.x1Mm * 3.4).toFixed(1)} ${(480 - wire.y1Mm * 2.8).toFixed(1)} m ${(55 + wire.x2Mm * 3.4).toFixed(1)} ${(480 - wire.y2Mm * 2.8).toFixed(1)} l S`,
    );
  }
  for (const p of sheet?.parts ?? []) {
    const px = 55 + p.xMm * 3.4;
    const py = 480 - p.yMm * 2.8;
    p1.push(`0.6 w ${(px - 10).toFixed(1)} ${(py - 6).toFixed(1)} 20 12 re S`);
    p1.push(
      `BT /F1 8 Tf ${(px - 8).toFixed(1)} ${(py + 9).toFixed(1)} Td (${escPdf(p.refDes)}) Tj ET`,
    );
  }

  const b = boardBounds(data);
  const scale = Math.min(680 / Math.max(10, b.maxX - b.minX), 380 / Math.max(10, b.maxY - b.minY));
  const ox = 80;
  const oy = 110;
  const tx = (x: number) => ox + (x - b.minX) * scale;
  const ty = (y: number) => oy + (b.maxY - y) * scale;
  const p2 = [
    'BT /F1 18 Tf 48 545 Td (3DAnywhere Electronics - Board & Drill Drawing) Tj ET',
    `BT /F1 11 Tf 48 522 Td (Layers: ${String(data.pcb2d.layerCount)} | Traces: ${String(data.pcb2d.traces.length)} | Flip Dowels: ${String(data.pcb2d.flipDowels?.length ?? 0)}) Tj ET`,
  ];
  const firstPt = data.pcb2d.boardOutlineMm[0];
  if (firstPt && data.pcb2d.boardOutlineMm.length >= 2) {
    const pts = data.pcb2d.boardOutlineMm;
    p2.push(`1.2 w ${tx(firstPt.xMm).toFixed(1)} ${ty(firstPt.yMm).toFixed(1)} m`);
    for (let i = 1; i < pts.length; i += 1) {
      const pt = pts[i];
      if (pt) p2.push(`${tx(pt.xMm).toFixed(1)} ${ty(pt.yMm).toFixed(1)} l`);
    }
    p2.push('h S');
  }
  for (const tr of data.pcb2d.traces) {
    p2.push(
      `0.9 w ${tx(tr.x1Mm).toFixed(1)} ${ty(tr.y1Mm).toFixed(1)} m ${tx(tr.x2Mm).toFixed(1)} ${ty(tr.y2Mm).toFixed(1)} l S`,
    );
  }
  for (const d of data.pcb2d.flipDowels ?? []) {
    const r = Math.max(3, (d.drillMm / 2) * scale);
    p2.push(
      `0.8 w ${(tx(d.xMm) - r).toFixed(1)} ${(ty(d.yMm) - r).toFixed(1)} ${(r * 2).toFixed(1)} ${(r * 2).toFixed(1)} re S`,
    );
  }

  const bom = buildBomRows(data, variantId);
  const p3 = [
    'BT /F1 18 Tf 48 545 Td (3DAnywhere Electronics - Assembly & BOM) Tj ET',
    `BT /F1 11 Tf 48 522 Td (RefDes   Value   Footprint   Qty   MPN/LCSC   DNP) Tj ET`,
  ];
  bom.slice(0, 26).forEach((row, idx) => {
    const y = 496 - idx * 16;
    const text = `${row.refDesList.join(' ')} | ${row.value} | ${row.footprint} | ${String(row.qty)} | ${row.mpnLcsc} | ${row.dnp ? 'DNP' : 'NO'}`;
    p3.push(`BT /F1 9 Tf 48 ${String(y)} Td (${escPdf(text)}) Tj ET`);
  });
  return buildPdfDoc([p1.join('\n'), p2.join('\n'), p3.join('\n')]);
}
