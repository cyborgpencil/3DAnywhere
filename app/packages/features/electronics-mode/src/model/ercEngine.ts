import type { ElectronicsPinDirection, ElectronicsProjectData } from '@3da/core';
import { getLibraryPart, resolvePartActiveSymbol } from '../library';
import { pointKey, samePoint, transformPinWorldMm } from './geometry';

export type ErcCode =
  | 'UNCONNECTED_PIN'
  | 'OUTPUT_SHORT'
  | 'MISSING_POWER_FLAG'
  | 'DUPLICATE_REFDES'
  | 'SINGLE_PIN_NET'
  | 'MISSING_VALUE';

export type ErcSeverity = 'error' | 'warning';

/** One clickable ERC finding anchored to a sheet and schematic world coordinate. */
export type ErcFinding = {
  readonly id: string;
  readonly code: ErcCode;
  readonly severity: ErcSeverity;
  readonly message: string;
  readonly sheetId: string;
  readonly sheetName: string;
  readonly xMm: number;
  readonly yMm: number;
  readonly partId?: string | undefined;
  readonly netId?: string | undefined;
};

export type ErcReport = {
  readonly findings: readonly ErcFinding[];
  readonly errorCount: number;
  readonly warningCount: number;
};

type PinRecord = {
  readonly sheetId: string;
  readonly sheetName: string;
  readonly partId: string;
  readonly refDes: string;
  readonly pinNumber: string;
  readonly pinName: string;
  readonly direction: ElectronicsPinDirection;
  readonly xMm: number;
  readonly yMm: number;
  readonly key: string;
  readonly netId: string;
};

function buildSheetPointIndex(data: ElectronicsProjectData): {
  readonly pins: readonly PinRecord[];
  readonly connectedPoints: ReadonlySet<string>;
  readonly ncPoints: ReadonlySet<string>;
  readonly netByPinKey: ReadonlyMap<string, string>;
  readonly powerNetsDrivenBySymbol: ReadonlySet<string>;
} {
  const connectedPoints = new Set<string>();
  const ncPoints = new Set<string>();
  const pins: PinRecord[] = [];
  const pinCountByPt = new Map<string, number>();
  const netByPinKey = new Map<string, string>();
  const powerNetsDrivenBySymbol = new Set<string>();

  for (const net of data.nets) {
    for (const ref of net.pins) {
      netByPinKey.set(`${ref.partId}:${ref.pinNumber}`, net.id);
    }
  }
  for (const sheet of data.sheets) {
    for (const w of sheet.wires) {
      connectedPoints.add(`${sheet.id}|${pointKey(w.x1Mm, w.y1Mm)}`);
      connectedPoints.add(`${sheet.id}|${pointKey(w.x2Mm, w.y2Mm)}`);
    }
    for (const lbl of sheet.netLabels) {
      connectedPoints.add(`${sheet.id}|${pointKey(lbl.xMm, lbl.yMm)}`);
    }
    for (const nc of sheet.noConnects) {
      ncPoints.add(`${sheet.id}|${pointKey(nc.xMm, nc.yMm)}`);
    }
    for (const part of sheet.parts) {
      const lib = getLibraryPart(part.libraryPartId);
      if (!lib) continue;
      if (part.powerSymbol || lib.powerSymbol) {
        const netName = part.netOverride ?? lib.netOverride;
        if (netName) powerNetsDrivenBySymbol.add(netName);
        continue;
      }
      const sym = resolvePartActiveSymbol(part, lib);
      for (const pin of sym.pins) {
        const pt = transformPinWorldMm(part, pin);
        const sKey = `${sheet.id}|${pointKey(pt.xMm, pt.yMm)}`;
        pinCountByPt.set(sKey, (pinCountByPt.get(sKey) ?? 0) + 1);
        const devId = part.deviceGroupId ?? part.id;
        pins.push({
          sheetId: sheet.id,
          sheetName: sheet.name,
          partId: part.id,
          refDes: part.refDes,
          pinNumber: pin.number,
          pinName: pin.name,
          direction: pin.direction,
          xMm: pt.xMm,
          yMm: pt.yMm,
          key: sKey,
          netId: netByPinKey.get(`${devId}:${pin.number}`) ?? '',
        });
      }
    }
  }
  for (const [k, cnt] of pinCountByPt.entries()) {
    if (cnt >= 2) connectedPoints.add(k);
  }
  return { pins, connectedPoints, ncPoints, netByPinKey, powerNetsDrivenBySymbol };
}

function checkPartsRules(data: ElectronicsProjectData, out: ErcFinding[]): void {
  const seenByRef = new Map<string, string>();
  for (const sheet of data.sheets) {
    for (const part of sheet.parts) {
      const lib = getLibraryPart(part.libraryPartId);
      if (part.powerSymbol || lib?.powerSymbol) continue;
      const devId = part.deviceGroupId ?? part.id;
      const prevDev = seenByRef.get(part.refDes);
      if (prevDev && prevDev !== devId) {
        out.push({
          id: `erc-dup-${part.id}`,
          code: 'DUPLICATE_REFDES',
          severity: 'error',
          message: `Duplicate RefDes ${part.refDes} on ${sheet.name}.`,
          sheetId: sheet.id,
          sheetName: sheet.name,
          xMm: part.xMm,
          yMm: part.yMm,
          partId: part.id,
        });
      } else {
        seenByRef.set(part.refDes, devId);
      }
      if (lib?.category !== 'mechanical' && part.value.trim() === '') {
        out.push({
          id: `erc-val-${part.id}`,
          code: 'MISSING_VALUE',
          severity: 'warning',
          message: `${part.refDes} is missing a Value.`,
          sheetId: sheet.id,
          sheetName: sheet.name,
          xMm: part.xMm,
          yMm: part.yMm,
          partId: part.id,
        });
      }
    }
  }
}

function checkNetRules(
  data: ElectronicsProjectData,
  pins: readonly PinRecord[],
  powerNetsDrivenBySymbol: ReadonlySet<string>,
  out: ErcFinding[],
): void {
  const pinsByNet = new Map<string, PinRecord[]>();
  for (const p of pins) {
    if (!p.netId) continue;
    const list = pinsByNet.get(p.netId) ?? [];
    list.push(p);
    pinsByNet.set(p.netId, list);
  }
  for (const net of data.nets) {
    const netPins = pinsByNet.get(net.id) ?? [];
    const first = netPins[0];
    if (!first) continue;
    const outputs = netPins.filter((p) => p.direction === 'output' || p.direction === 'power_out');
    if (outputs.length >= 2) {
      out.push({
        id: `erc-short-${net.id}`,
        code: 'OUTPUT_SHORT',
        severity: 'error',
        message: `Output-to-output short on net ${net.name} (${outputs.map((o) => `${o.refDes}.${o.pinNumber}`).join(', ')}).`,
        sheetId: first.sheetId,
        sheetName: first.sheetName,
        xMm: first.xMm,
        yMm: first.yMm,
        partId: first.partId,
        netId: net.id,
      });
    }
    const hasPowerIn = netPins.some((p) => p.direction === 'power_in');
    const hasPowerOut = netPins.some((p) => p.direction === 'power_out');
    if (hasPowerIn && !hasPowerOut && !powerNetsDrivenBySymbol.has(net.name)) {
      out.push({
        id: `erc-pwr-${net.id}`,
        code: 'MISSING_POWER_FLAG',
        severity: 'error',
        message: `Net ${net.name} feeds power_in pin(s) without a power symbol or power_out driver.`,
        sheetId: first.sheetId,
        sheetName: first.sheetName,
        xMm: first.xMm,
        yMm: first.yMm,
        partId: first.partId,
        netId: net.id,
      });
    }
    if (!net.isPower && net.pins.length === 1) {
      out.push({
        id: `erc-onepin-${net.id}`,
        code: 'SINGLE_PIN_NET',
        severity: 'warning',
        message: `Net ${net.name} has only 1 connected pin (${first.refDes}.${first.pinNumber}).`,
        sheetId: first.sheetId,
        sheetName: first.sheetName,
        xMm: first.xMm,
        yMm: first.yMm,
        partId: first.partId,
        netId: net.id,
      });
    }
  }
}

/** Runs all 6 Phase 2 schematic ERC rules across every sheet. */
export function runSchematicErc(data: ElectronicsProjectData): ErcReport {
  const out: ErcFinding[] = [];
  const idx = buildSheetPointIndex(data);
  for (const pin of idx.pins) {
    if (pin.direction === 'nc') continue;
    const isConnected = idx.connectedPoints.has(pin.key) || pin.netId.length > 0;
    const sheet = data.sheets.find((s) => s.id === pin.sheetId);
    const hasNc =
      idx.ncPoints.has(pin.key) ||
      Boolean(sheet?.noConnects.some((nc) => samePoint(nc.xMm, nc.yMm, pin.xMm, pin.yMm)));
    if (!isConnected && !hasNc) {
      out.push({
        id: `erc-unc-${pin.partId}-${pin.pinNumber}`,
        code: 'UNCONNECTED_PIN',
        severity: 'error',
        message: `Unconnected pin ${pin.refDes}.${pin.pinNumber} (${pin.pinName}) on ${pin.sheetName}.`,
        sheetId: pin.sheetId,
        sheetName: pin.sheetName,
        xMm: pin.xMm,
        yMm: pin.yMm,
        partId: pin.partId,
      });
    }
  }
  checkPartsRules(data, out);
  checkNetRules(data, idx.pins, idx.powerNetsDrivenBySymbol, out);
  const errorCount = out.filter((f) => f.severity === 'error').length;
  return {
    findings: out,
    errorCount,
    warningCount: out.length - errorCount,
  };
}
