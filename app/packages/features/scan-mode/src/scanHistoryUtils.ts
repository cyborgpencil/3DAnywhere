import {
  updateFeatureCommand,
  upsertScanReFeatureCommand,
  type Command,
  type ComponentNode,
  type Feature,
  type ProjectDocument,
  type ScanReFeatureRecord,
} from '@3da/core';
import type { ScanHistoryEntry } from './scanValidationTypes';

type ParamMeta = {
  key?: string;
  label?: string;
  val?: number;
  min?: number;
  max?: number;
  unit?: string;
};

function readEditableReParam(rec: ScanReFeatureRecord): ParamMeta {
  const candidates: readonly (readonly [string, string, number, number, string])[] = [
    ['offsetMm', 'Offset', -200, 200, 'mm'],
    ['thicknessMm', 'Thickness', 0.2, 50, 'mm'],
    ['clearanceMm', 'Clearance', 0, 20, 'mm'],
    ['toleranceMm', 'Tol', 0.01, 10, 'mm'],
  ];
  for (const [key, label, min, max, unit] of candidates) {
    const raw = rec.params[key];
    if (typeof raw === 'number' && Number.isFinite(raw)) {
      return { key, label, val: raw, min, max, unit };
    }
  }
  return {};
}

function readEditablePartsParam(feat: Feature): ParamMeta {
  if (feat.kind === 'extrude') {
    return {
      key: 'distanceMm',
      label: 'Distance',
      val: feat.distanceMm,
      min: 0.1,
      max: 500,
      unit: 'mm',
    };
  }
  if (feat.kind === 'revolve') {
    return { key: 'angleDeg', label: 'Angle', val: feat.angleDeg, min: 1, max: 360, unit: '°' };
  }
  if (feat.kind === 'fillet') {
    return {
      key: 'radiusMm',
      label: 'Radius',
      val: feat.radiusMm,
      min: 0.05,
      max: 100,
      unit: 'mm',
    };
  }
  if (feat.kind === 'hole') {
    return {
      key: 'diameterMm',
      label: 'Diameter',
      val: feat.diameterMm,
      min: 0.5,
      max: 100,
      unit: 'mm',
    };
  }
  return {};
}

/** Collects linked Scan RE records and Parts timeline features into a unified history list (F6.3). */
export function collectLinkedReHistory(doc: ProjectDocument): readonly ScanHistoryEntry[] {
  const out: ScanHistoryEntry[] = [];
  for (const rec of doc.scanRe?.features ?? []) {
    const p = readEditableReParam(rec);
    out.push({
      id: `re:${rec.id}`,
      source: 'scan-re',
      kind: rec.kind,
      name: rec.name,
      suppressed: rec.suppressed,
      scanId: rec.scanId,
      ...(p.key
        ? {
            paramKey: p.key,
            paramLabel: p.label,
            paramValue: p.val,
            paramMin: p.min,
            paramMax: p.max,
            paramUnit: p.unit,
          }
        : {}),
    });
  }
  const activeComp = doc.nodes[doc.activeComponentId] as ComponentNode | undefined;
  const features = activeComp?.kind === 'component' ? activeComp.features : [];
  for (const feat of features) {
    if (
      feat.kind !== 'extrude' &&
      feat.kind !== 'revolve' &&
      feat.kind !== 'fillet' &&
      feat.kind !== 'hole' &&
      feat.kind !== 'boolean' &&
      feat.kind !== 'bridge' &&
      feat.kind !== 'loft' &&
      feat.kind !== 'shell'
    ) {
      continue;
    }
    const p = readEditablePartsParam(feat);
    out.push({
      id: `feat:${feat.id}`,
      source: 'parts-feature',
      kind: feat.kind,
      name: feat.name,
      suppressed: feat.suppressed,
      linkedNodeId: feat.id,
      ...(p.key
        ? {
            paramKey: p.key,
            paramLabel: p.label,
            paramValue: p.val,
            paramMin: p.min,
            paramMax: p.max,
            paramUnit: p.unit,
          }
        : {}),
    });
  }
  return out;
}

/** Builds an undoable command updating a linked RE or Parts history feature parameter. */
export function buildHistoryParamEditCommand(
  doc: ProjectDocument,
  entry: ScanHistoryEntry,
  nextValue: number,
): Command | null {
  if (!entry.paramKey || !Number.isFinite(nextValue)) return null;
  if (entry.source === 'scan-re') {
    const rawId = entry.id.slice(3);
    const existing = (doc.scanRe?.features ?? []).find((f) => f.id === rawId);
    if (!existing) return null;
    return upsertScanReFeatureCommand({
      ...existing,
      params: { ...existing.params, [entry.paramKey]: nextValue },
    });
  }
  const compId = doc.activeComponentId;
  const activeComp = doc.nodes[compId] as ComponentNode | undefined;
  if (activeComp?.kind !== 'component') return null;
  const featId = entry.linkedNodeId ?? entry.id.slice(5);
  const feat = activeComp.features.find((f) => f.id === featId);
  if (!feat) return null;
  if (feat.kind === 'extrude' && entry.paramKey === 'distanceMm') {
    return updateFeatureCommand(compId, feat.id, { distanceMm: Math.max(0.1, nextValue) });
  }
  if (feat.kind === 'revolve' && entry.paramKey === 'angleDeg') {
    return updateFeatureCommand(compId, feat.id, {
      angleDeg: Math.min(360, Math.max(1, nextValue)),
    });
  }
  if (feat.kind === 'fillet' && entry.paramKey === 'radiusMm') {
    return updateFeatureCommand(compId, feat.id, { radiusMm: Math.max(0.05, nextValue) });
  }
  if (feat.kind === 'hole' && entry.paramKey === 'diameterMm') {
    return updateFeatureCommand(compId, feat.id, { diameterMm: Math.max(0.5, nextValue) });
  }
  return null;
}

/** Runs a rebuild function safely, preserving previous valid output on any error. */
export async function runSafeHistoryRebuild(
  rebuildFn: () => Promise<boolean>,
  onRestoreValid?: () => void,
): Promise<{ readonly ok: boolean; readonly keptPreviousValid: boolean; readonly note: string }> {
  try {
    const ok = await rebuildFn();
    if (!ok) {
      onRestoreValid?.();
      return {
        ok: false,
        keptPreviousValid: true,
        note: 'Rebuild failed; kept previous valid geometry.',
      };
    }
    return { ok: true, keptPreviousValid: false, note: 'Rebuild complete.' };
  } catch {
    onRestoreValid?.();
    return {
      ok: false,
      keptPreviousValid: true,
      note: 'Rebuild failed; kept previous valid geometry.',
    };
  }
}
