export type SendStatus = {
  readonly tone: 'ok' | 'error' | 'info';
  readonly message: string;
};

/**
 * Posts the spike JSON payload to `/api/spike-results` and returns user-facing status.
 */
export async function postSpikeResults(jsonText: string): Promise<SendStatus> {
  try {
    const response = await fetch('/api/spike-results', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: jsonText,
    });
    if (!response.ok) {
      throw new Error(`HTTP ${String(response.status)}`);
    }
    const data = (await response.json()) as { ok?: boolean; receivedAt?: string };
    return {
      tone: 'ok',
      message: `Results sent (${data.receivedAt ?? 'acknowledged'}).`,
    };
  } catch (error: unknown) {
    const detail = error instanceof Error ? error.message : String(error);
    return {
      tone: 'error',
      message: `Send failed (${detail}). Use Download JSON or Copy JSON below.`,
    };
  }
}

/**
 * Triggers a client-side JSON file download for the current spike results.
 */
export function downloadSpikeJson(jsonText: string, timestamp: string): SendStatus {
  const blob = new Blob([jsonText], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `3da-phase0-spike-${timestamp.replaceAll(':', '-')}.json`;
  link.click();
  URL.revokeObjectURL(url);
  return { tone: 'info', message: 'Downloaded spike JSON file.' };
}

/**
 * Copies the current spike JSON payload to the system clipboard.
 */
export async function copySpikeJson(jsonText: string): Promise<SendStatus> {
  try {
    await navigator.clipboard.writeText(jsonText);
    return { tone: 'ok', message: 'Copied spike JSON to clipboard.' };
  } catch {
    return {
      tone: 'error',
      message: 'Clipboard copy failed. Use Download JSON instead.',
    };
  }
}
