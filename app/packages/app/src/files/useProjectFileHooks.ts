import { useEffect, useRef, useState } from 'react';
import type { FileMenuProject, FileMenuSnapshot } from '@3da/ui';
import type { ProjectIndexEntry, SnapshotMeta } from '@3da/io';
import type { AppRuntime } from '../runtime';
import {
  getIncludeScansInSharePref,
  getLayFlatExportPref,
  getPreserveAssemblyExportPref,
  setIncludeScansInSharePref,
  setLayFlatExportPref,
  setPreserveAssemblyExportPref,
} from './exportPrefs';

function formatSnapshotLabel(meta: SnapshotMeta): string {
  const time = new Date(meta.createdAt).toLocaleString();
  return meta.label ?? `Snapshot ${String(meta.sequence)} · ${time}`;
}

export function useFileLists(runtime: AppRuntime, projectId: string, refreshTick: number) {
  const [recent, setRecent] = useState<readonly FileMenuProject[]>([]);
  const [snapshots, setSnapshots] = useState<readonly FileMenuSnapshot[]>([]);
  const prevProjectIdRef = useRef(projectId);
  useEffect(() => {
    if (prevProjectIdRef.current !== projectId) {
      prevProjectIdRef.current = projectId;
      setSnapshots([]);
    }
    let cancelled = false;
    void Promise.all([
      runtime.storage.listProjects(),
      runtime.storage.listSnapshots(projectId),
    ]).then(([projects, snap]) => {
      if (cancelled) return;
      setRecent(
        [...projects]
          .sort((a: ProjectIndexEntry, b: ProjectIndexEntry) => b.lastOpenedAt - a.lastOpenedAt)
          .slice(0, 5)
          .map((entry) => ({ id: entry.id, name: entry.name })),
      );
      setSnapshots(
        [...snap]
          .reverse()
          .slice(0, 10)
          .map((meta) => ({
            id: meta.id,
            label: formatSnapshotLabel(meta),
          })),
      );
    });
    return () => {
      cancelled = true;
    };
  }, [runtime, projectId, refreshTick]);
  return { recent, snapshots };
}

export function useLayFlatExport() {
  const [layFlatExport, setLayFlatExport] = useState(() => getLayFlatExportPref());
  const [preserveAssemblyExport, setPreserveAssemblyExport] = useState(() =>
    getPreserveAssemblyExportPref(),
  );
  const onToggleLayFlatExport = () => {
    setLayFlatExport((prev) => {
      const next = !prev;
      setLayFlatExportPref(next);
      return next;
    });
  };
  const onTogglePreserveAssemblyExport = () => {
    setPreserveAssemblyExport((prev) => {
      const next = !prev;
      setPreserveAssemblyExportPref(next);
      return next;
    });
  };
  return {
    layFlatExport,
    onToggleLayFlatExport,
    preserveAssemblyExport,
    onTogglePreserveAssemblyExport,
  };
}

export function useIncludeScansInShare() {
  const [includeScansInShare, setIncludeScansInShare] = useState(() =>
    getIncludeScansInSharePref(),
  );
  const onToggleIncludeScansInShare = () => {
    setIncludeScansInShare((prev) => {
      const next = !prev;
      setIncludeScansInSharePref(next);
      return next;
    });
  };
  return { includeScansInShare, onToggleIncludeScansInShare };
}
