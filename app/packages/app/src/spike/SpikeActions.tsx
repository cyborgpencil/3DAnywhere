export type SpikeActionsProps = {
  readonly running: boolean;
  readonly onRunAll: () => void;
  readonly onSendResults: () => void;
  readonly onDownloadJson: () => void;
  readonly onCopyJson: () => void;
};

export function SpikeActions({
  running,
  onRunAll,
  onSendResults,
  onDownloadJson,
  onCopyJson,
}: SpikeActionsProps) {
  return (
    <section className="spike-actions">
      <button
        type="button"
        className="spike-button spike-button-primary"
        data-testid="spike-run-all"
        disabled={running}
        onClick={onRunAll}
      >
        {running ? 'Running...' : 'Run all'}
      </button>
      <button
        type="button"
        className="spike-button spike-button-secondary"
        data-testid="spike-send-results"
        onClick={onSendResults}
      >
        Send results
      </button>
      <button
        type="button"
        className="spike-button spike-button-secondary"
        data-testid="spike-download-json"
        onClick={onDownloadJson}
      >
        Download JSON
      </button>
      <button
        type="button"
        className="spike-button spike-button-secondary"
        data-testid="spike-copy-json"
        onClick={onCopyJson}
      >
        Copy JSON
      </button>
    </section>
  );
}
