import type { ReactElement } from 'react';
import type { PhotoTraceParams } from '../photoTraceTypes';
import type { PhotoTraceAiControlApi } from './usePhotoTraceAiState';

function statusText(aiPack: PhotoTraceAiControlApi['aiPack']): string {
  if (aiPack.status === 'installed') return `Cached offline (v${aiPack.version})`;
  if (aiPack.status === 'downloading') return 'Caching…';
  if (aiPack.status === 'error') return 'Cache error';
  return `Not cached (${aiPack.sizeLabel})`;
}

function AiSeedButtonsRow({
  fgCount,
  bgCount,
  seedCount,
  ai,
  disabled,
}: {
  readonly fgCount: number;
  readonly bgCount: number;
  readonly seedCount: number;
  readonly ai: PhotoTraceAiControlApi;
  readonly disabled: boolean;
}): ReactElement {
  return (
    <div className="ptr-row">
      <button
        type="button"
        className={`ptr-btn${ai.seedMode === 'fg' ? ' ptr-btn--active' : ''}`}
        disabled={disabled}
        data-testid="photo-trace-seed-fg"
        onClick={() => {
          ai.setSeedMode(ai.seedMode === 'fg' ? 'off' : 'fg');
        }}
      >
        + Object ({String(fgCount)})
      </button>
      <button
        type="button"
        className={`ptr-btn${ai.seedMode === 'bg' ? ' ptr-btn--active' : ''}`}
        disabled={disabled}
        data-testid="photo-trace-seed-bg"
        onClick={() => {
          ai.setSeedMode(ai.seedMode === 'bg' ? 'off' : 'bg');
        }}
      >
        - Bg ({String(bgCount)})
      </button>
      <button
        type="button"
        className="ptr-btn"
        disabled={seedCount === 0}
        data-testid="photo-trace-seed-clear"
        onClick={ai.clearSeeds}
      >
        Clear
      </button>
    </div>
  );
}

function AiPackInstalledControls({
  params,
  updateParams,
  ai,
  confidencePct,
}: {
  readonly params: PhotoTraceParams;
  readonly updateParams: (patch: Partial<PhotoTraceParams>) => void;
  readonly ai: PhotoTraceAiControlApi;
  readonly confidencePct: number | null;
}): ReactElement {
  const fgCount = params.foregroundSeeds.filter((s) => s.kind === 'fg').length;
  const bgCount = params.foregroundSeeds.filter((s) => s.kind === 'bg').length;
  return (
    <>
      <label className="ptr-check">
        <input
          type="checkbox"
          data-testid="photo-trace-ai-toggle"
          checked={params.aiOutlineEnabled}
          onChange={(e) => {
            updateParams({ aiOutlineEnabled: e.target.checked });
          }}
        />
        <span>AI foreground outline</span>
      </label>
      <label className="ptr-check">
        <input
          type="checkbox"
          data-testid="photo-trace-shadow-cleanup"
          disabled={!params.aiOutlineEnabled}
          checked={params.shadowCleanup}
          onChange={(e) => {
            updateParams({ shadowCleanup: e.target.checked });
          }}
        />
        <span>Shadow & glare cleanup</span>
      </label>
      <AiSeedButtonsRow
        fgCount={fgCount}
        bgCount={bgCount}
        seedCount={params.foregroundSeeds.length}
        ai={ai}
        disabled={!params.aiOutlineEnabled}
      />
      <div className="ptr-field__row">
        <span className="ptr-meta">
          {confidencePct !== null ? `Confidence: ${String(confidencePct)}%` : 'Offline ready'}
        </span>
        <button
          type="button"
          className="ptr-btn"
          data-testid="photo-trace-ai-remove-btn"
          onClick={() => {
            void ai.uninstallAiPack();
          }}
        >
          Remove pack
        </button>
      </div>
    </>
  );
}

/** Opt-in on-demand AI foreground outlining + shadow cleanup + `+ Object` / `- Bg` seed pins. */
export function PhotoTraceAiSection({
  params,
  updateParams,
  ai,
  confidencePct,
}: {
  readonly params: PhotoTraceParams;
  readonly updateParams: (patch: Partial<PhotoTraceParams>) => void;
  readonly ai: PhotoTraceAiControlApi;
  readonly confidencePct: number | null;
}): ReactElement {
  const installed = ai.aiPack.status === 'installed';
  const downloading = ai.aiPack.status === 'downloading';

  return (
    <div className="ptr-card">
      <div className="ptr-field__row" style={{ marginBottom: 6 }}>
        <strong>AI Outline</strong>
        <span className="ptr-meta" data-testid="photo-trace-ai-status">
          {statusText(ai.aiPack)}
        </span>
      </div>
      {!installed ? (
        <button
          type="button"
          className="ptr-btn ptr-btn--primary"
          style={{ width: '100%' }}
          disabled={downloading}
          data-testid="photo-trace-ai-download-btn"
          title="Opt-in download cached offline in Cache Storage (keeps startup JS unchanged)"
          onClick={() => {
            void ai.downloadAiPack();
          }}
        >
          {downloading ? 'Downloading pack…' : `Enable AI Pack (${ai.aiPack.sizeLabel})`}
        </button>
      ) : (
        <AiPackInstalledControls
          params={params}
          updateParams={updateParams}
          ai={ai}
          confidencePct={confidencePct}
        />
      )}
    </div>
  );
}
