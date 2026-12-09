export type DiagnosticsJsonEntry = {
  readonly ts: string;
  readonly level: string;
  readonly source: string;
  readonly message: string;
};

/** Formats a byte count into human-readable B / KB / MB / GB units. */
export function formatBytesHuman(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return '0 B';
  }
  if (bytes < 1024) {
    return `${String(Math.round(bytes))} B`;
  }
  const kb = bytes / 1024;
  if (kb < 1024) {
    return `${kb.toFixed(1)} KB`;
  }
  const mb = kb / 1024;
  if (mb < 1024) {
    return `${mb.toFixed(1)} MB`;
  }
  const gb = mb / 1024;
  return `${gb.toFixed(2)} GB`;
}

/** Computes clamped 0..100 storage bar fill percentage. */
export function computeUsagePercent(usageBytes: number | null, quotaBytes: number | null): number {
  if (
    usageBytes === null ||
    quotaBytes === null ||
    !Number.isFinite(usageBytes) ||
    !Number.isFinite(quotaBytes) ||
    quotaBytes <= 0
  ) {
    return 0;
  }
  const pct = (usageBytes / quotaBytes) * 100;
  return Math.max(0, Math.min(100, Math.round(pct * 10) / 10));
}

/** Formats the active project's last `.3da` export timestamp for local display. */
export function formatLastExportTime(
  exportedAt: number | null,
  nowMs: number = Date.now(),
): string {
  if (exportedAt === null || !Number.isFinite(exportedAt) || exportedAt <= 0) {
    return 'Not exported yet';
  }
  const diffMin = Math.max(0, Math.floor((nowMs - exportedAt) / 60_000));
  const date = new Date(exportedAt);
  const now = new Date(nowMs);
  const hhmm = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();
  const rel =
    diffMin < 1
      ? 'just now'
      : diffMin < 60
        ? `${String(diffMin)} min ago`
        : diffMin < 1440
          ? `${String(Math.floor(diffMin / 60))} h ago`
          : `${String(Math.floor(diffMin / 1440))} d ago`;
  if (sameDay) {
    return `Today, ${hhmm} (${rel})`;
  }
  return `${date.toLocaleDateString()} ${hhmm} (${rel})`;
}

/** Formats local scrubbed OPFS diagnostics entries into a portable JSON payload (zero telemetry). */
export function buildDiagnosticsJsonPayload(args: {
  readonly appVersion: string;
  readonly entries: readonly DiagnosticsJsonEntry[];
  readonly byteLength: number;
  readonly maxBytes: number;
  readonly maxEntries: number;
}): string {
  return JSON.stringify(
    {
      app: '3DAnywhere',
      version: args.appVersion,
      localOnly: true,
      entryCount: args.entries.length,
      maxEntries: args.maxEntries,
      byteLength: args.byteLength,
      maxBytes: args.maxBytes,
      entries: args.entries,
    },
    null,
    2,
  );
}
