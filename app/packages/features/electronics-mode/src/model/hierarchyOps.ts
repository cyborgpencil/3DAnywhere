import type {
  ElectronicsProjectData,
  SchematicModuleInstance,
  SchematicModulePortPin,
  SchematicPort,
  SchematicPortDirection,
} from '@3da/core';
import { roundMm } from './geometry';
import { recomputeUnifiedModel } from './netlistSync';

/** Adds a named hierarchical port on the target schematic sheet. */
export function addSheetPort(
  data: ElectronicsProjectData,
  sheetId: string,
  name: string,
  direction: SchematicPortDirection,
  xMm: number,
  yMm: number,
): ElectronicsProjectData {
  const cleanName = name.trim();
  if (!cleanName) return data;
  const port: SchematicPort = {
    id: `port-${String(Date.now())}-${String(Math.floor(Math.random() * 1000))}`,
    name: cleanName,
    direction,
    xMm: roundMm(xMm),
    yMm: roundMm(yMm),
    netId: 'net-unassigned',
  };
  const sheets = data.sheets.map((s) =>
    s.id === sheetId ? { ...s, ports: [...(s.ports ?? []), port] } : s,
  );
  return recomputeUnifiedModel({ ...data, sheets });
}

/** Removes a hierarchical port from a schematic sheet. */
export function deleteSheetPort(
  data: ElectronicsProjectData,
  sheetId: string,
  portId: string,
): ElectronicsProjectData {
  const sheets = data.sheets.map((s) =>
    s.id === sheetId ? { ...s, ports: (s.ports ?? []).filter((p) => p.id !== portId) } : s,
  );
  return recomputeUnifiedModel({ ...data, sheets });
}

function buildPinsFromSubsheetPorts(
  ports: readonly SchematicPort[],
  wMm: number,
  hMm: number,
): readonly SchematicModulePortPin[] {
  const left = ports.filter((p) => p.direction === 'input' || p.direction === 'power');
  const right = ports.filter((p) => p.direction === 'output' || p.direction === 'bidirectional');
  const out: SchematicModulePortPin[] = [];
  const stepL = hMm / (left.length + 1);
  left.forEach((p, idx) => {
    out.push({
      id: `mp-${p.id}`,
      name: p.name,
      direction: p.direction,
      relXMm: 0,
      relYMm: roundMm(stepL * (idx + 1)),
      netId: p.netId,
    });
  });
  const stepR = hMm / (right.length + 1);
  right.forEach((p, idx) => {
    out.push({
      id: `mp-${p.id}`,
      name: p.name,
      direction: p.direction,
      relXMm: wMm,
      relYMm: roundMm(stepR * (idx + 1)),
      netId: p.netId,
    });
  });
  return out;
}

/** Places a hierarchical module block on `parentSheetId` referencing `targetSheetId`. */
export function instantiateModuleOnSheet(
  data: ElectronicsProjectData,
  parentSheetId: string,
  targetSheetId: string,
  xMm: number,
  yMm: number,
): { readonly data: ElectronicsProjectData; readonly moduleId: string | null } {
  if (parentSheetId === targetSheetId) return { data, moduleId: null };
  const target = data.sheets.find((s) => s.id === targetSheetId);
  if (!target) return { data, moduleId: null };
  const targetPorts = target.ports ?? [];
  const wMm = 32;
  const hMm = roundMm(Math.max(16, Math.max(2, targetPorts.length) * 6));
  const moduleId = `mod-${String(Date.now())}-${String(Math.floor(Math.random() * 1000))}`;
  const mod: SchematicModuleInstance = {
    id: moduleId,
    name: target.name,
    targetSheetId: target.id,
    xMm: roundMm(xMm),
    yMm: roundMm(yMm),
    wMm,
    hMm,
    ports: buildPinsFromSubsheetPorts(targetPorts, wMm, hMm),
  };
  const sheets = data.sheets.map((s) =>
    s.id === parentSheetId ? { ...s, modules: [...(s.modules ?? []), mod] } : s,
  );
  return { data: recomputeUnifiedModel({ ...data, sheets }), moduleId };
}

/** Refreshes a module block's exposed port pins from its linked child sheet's ports. */
export function syncModulePortsFromSubsheet(
  data: ElectronicsProjectData,
  moduleId: string,
): ElectronicsProjectData {
  const sheets = data.sheets.map((sheet) => {
    const mods = sheet.modules;
    if (!mods || !mods.some((m) => m.id === moduleId)) return sheet;
    return {
      ...sheet,
      modules: mods.map((m) => {
        if (m.id !== moduleId) return m;
        const target = data.sheets.find((s) => s.id === m.targetSheetId);
        if (!target) return m;
        const targetPorts = target.ports ?? [];
        const hMm = roundMm(Math.max(16, Math.max(2, targetPorts.length) * 6));
        return {
          ...m,
          name: target.name,
          hMm,
          ports: buildPinsFromSubsheetPorts(targetPorts, m.wMm, hMm),
        };
      }),
    };
  });
  return recomputeUnifiedModel({ ...data, sheets });
}
