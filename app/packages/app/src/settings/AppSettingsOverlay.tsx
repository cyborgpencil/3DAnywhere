import { useEffect, useState, useSyncExternalStore, type ReactElement } from 'react';
import { isFeatureEnabled } from '@3da/core';
import {
  DIAGNOSTICS_MAX_BYTES,
  DIAGNOSTICS_MAX_ENTRIES,
  downloadFile,
  getAppDiagnosticsLogger,
} from '@3da/io';
import { APP_VERSION_LABEL } from '../appVersion';
import { openDiagnosticsModal } from '../errors/errorsBus';
import type { AppRuntime } from '../runtime';
import {
  closeStorageDiagnosticsModal,
  getSettingsUiState,
  subscribeSettingsUi,
} from './settingsBus';
import {
  getLoadedSettingsFeature,
  loadSettingsFeature,
  type SettingsFeatureModule,
} from './settingsFeatureLoader';

export type AppSettingsOverlayProps = {
  readonly runtime: AppRuntime;
  readonly onOpenSnapshots: () => void;
};

type StorageStatsSnapshot = {
  readonly usageBytes: number | null;
  readonly quotaBytes: number | null;
  readonly projectCount: number;
  readonly snapshotCount: number;
  readonly lastExportedAt: number | null;
};

const EMPTY_STATS: StorageStatsSnapshot = {
  usageBytes: null,
  quotaBytes: null,
  projectCount: 0,
  snapshotCount: 0,
  lastExportedAt: null,
};

async function readBrowserQuota(): Promise<{
  readonly usageBytes: number | null;
  readonly quotaBytes: number | null;
}> {
  try {
    const storageApi =
      typeof navigator !== 'undefined'
        ? (navigator as { readonly storage?: StorageManager | undefined }).storage
        : undefined;
    if (typeof storageApi?.estimate !== 'function') {
      return { usageBytes: null, quotaBytes: null };
    }
    const est = await storageApi.estimate();
    return {
      usageBytes: typeof est.usage === 'number' ? est.usage : null,
      quotaBytes: typeof est.quota === 'number' ? est.quota : null,
    };
  } catch {
    return { usageBytes: null, quotaBytes: null };
  }
}

async function readStorageStats(runtime: AppRuntime): Promise<StorageStatsSnapshot> {
  const activeId = runtime.store.getDocument().id;
  const [quota, projects] = await Promise.all([
    readBrowserQuota(),
    runtime.storage.listProjects().catch(() => []),
  ]);
  const snapshotLists = await Promise.all(
    projects.map((p) => runtime.storage.listSnapshots(p.id).catch(() => [])),
  );
  const snapshotCount = snapshotLists.reduce((sum, list) => sum + list.length, 0);
  const activeEntry = projects.find((p) => p.id === activeId);
  return {
    usageBytes: quota.usageBytes,
    quotaBytes: quota.quotaBytes,
    projectCount: Math.max(projects.length, 1),
    snapshotCount,
    lastExportedAt: activeEntry?.lastExportedAt ?? null,
  };
}

function useSettingsOverlayState(open: boolean, runtime: AppRuntime) {
  const [mod, setMod] = useState<SettingsFeatureModule | null>(() => getLoadedSettingsFeature());
  const [stats, setStats] = useState<StorageStatsSnapshot>(EMPTY_STATS);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!open || mod) {
      return;
    }
    let cancelled = false;
    void loadSettingsFeature().then((loaded) => {
      if (!cancelled) {
        setMod(() => loaded);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [open, mod]);

  useEffect(() => {
    if (!open) {
      return;
    }
    let cancelled = false;
    setStatusMessage(null);
    void readStorageStats(runtime).then((next) => {
      if (!cancelled) {
        setStats(next);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [open, runtime]);

  return { mod, stats, statusMessage, setStatusMessage };
}

/** Lazily loads and renders set-02 Storage & diagnostics modal when enabled and triggered. */
export function AppSettingsOverlay({
  runtime,
  onOpenSnapshots,
}: AppSettingsOverlayProps): ReactElement | null {
  const ui = useSyncExternalStore(subscribeSettingsUi, getSettingsUiState);
  const logger = getAppDiagnosticsLogger();
  useSyncExternalStore(logger.subscribe, logger.formatText);
  const open = isFeatureEnabled('storageDiagnosticsPanel') && ui.storageDiagnosticsOpen;
  const { mod, stats, statusMessage, setStatusMessage } = useSettingsOverlayState(open, runtime);

  if (!open || !mod) {
    return null;
  }

  const doc = runtime.store.getDocument();
  const entries = logger.getEntries();
  const byteLength = logger.byteLength();

  return (
    <mod.StorageDiagnosticsModal
      visible
      projectName={doc.name}
      usageBytes={stats.usageBytes}
      quotaBytes={stats.quotaBytes}
      projectCount={stats.projectCount}
      snapshotCount={stats.snapshotCount}
      lastExportedAt={stats.lastExportedAt}
      logEntryCount={entries.length}
      logMaxEntries={DIAGNOSTICS_MAX_ENTRIES}
      logByteLength={byteLength}
      logMaxBytes={DIAGNOSTICS_MAX_BYTES}
      statusMessage={statusMessage}
      onManageSnapshots={() => {
        closeStorageDiagnosticsModal();
        onOpenSnapshots();
      }}
      onExportLogJson={() => {
        const json = mod.buildDiagnosticsJsonPayload({
          appVersion: APP_VERSION_LABEL,
          entries,
          byteLength,
          maxBytes: DIAGNOSTICS_MAX_BYTES,
          maxEntries: DIAGNOSTICS_MAX_ENTRIES,
        });
        downloadFile(new File([json], '3danywhere-diagnostics.json', { type: 'application/json' }));
        setStatusMessage('Exported .json');
      }}
      onOpenDiagnostics={() => {
        closeStorageDiagnosticsModal();
        openDiagnosticsModal();
      }}
      onClose={closeStorageDiagnosticsModal}
    />
  );
}
