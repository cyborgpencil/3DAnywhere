import type { ReactElement } from 'react';
import type { PhotoTraceImage, PhotoTraceStitchShot } from '../photoTraceTypes';
import type { PhotoTracePhase3Api } from './usePhotoTracePhase3State';

function StitchShotList({
  shots,
  onRemove,
}: {
  readonly shots: readonly PhotoTraceStitchShot[];
  readonly onRemove: (id: string) => void;
}): ReactElement | null {
  if (shots.length === 0) return null;
  return (
    <ul className="ptr-shot-list" data-testid="photo-trace-stitch-list">
      {shots.map((shot, idx) => (
        <li key={shot.id} className="ptr-shot-row">
          <span>
            {String(idx + 1)}. {shot.label} (
            {shot.markers?.map((m) => `#${String(m.id)}`).join(',') || 'no tags'})
          </span>
          <button
            type="button"
            className="ptr-btn ptr-shot-rm"
            aria-label={`Remove ${shot.label}`}
            onClick={() => {
              onRemove(shot.id);
            }}
          >
            ×
          </button>
        </li>
      ))}
    </ul>
  );
}

function StitchActionRow({ phase3 }: { readonly phase3: PhotoTracePhase3Api }): ReactElement {
  return (
    <div className="ptr-row">
      <button
        type="button"
        className="ptr-btn ptr-btn--primary"
        data-testid="photo-trace-stitch-run-btn"
        disabled={phase3.stitchShots.length < 2 || phase3.stitchBusy}
        title={
          phase3.stitchShots.length < 2
            ? 'Add at least 2 overlapping photos with shared markers'
            : 'Stitch shots into a unified 1:1 mm canvas'
        }
        onClick={() => {
          void phase3.runMultiShotStitch();
        }}
      >
        {phase3.stitchBusy ? 'Stitching…' : 'Stitch & trace'}
      </button>
      <button
        type="button"
        className="ptr-btn"
        data-testid="photo-trace-stitch-clear-btn"
        disabled={phase3.stitchShots.length === 0}
        onClick={phase3.clearStitchShots}
      >
        Clear
      </button>
    </div>
  );
}

/** Multi-shot photo stitching queue joining overlapping fiducial marker shots into one canvas. */
export function PhotoTraceStitchSection({
  phase3,
  currentPhoto,
}: {
  readonly phase3: PhotoTracePhase3Api;
  readonly currentPhoto: PhotoTraceImage | null;
}): ReactElement {
  return (
    <div className="ptr-card" data-testid="photo-trace-stitch-section">
      <div className="ptr-field__row" style={{ marginBottom: 4 }}>
        <strong>Multi-shot stitch</strong>
        <span className="ptr-meta">{String(phase3.stitchShots.length)} shot(s)</span>
      </div>
      <div className="ptr-row">
        <button
          type="button"
          className="ptr-btn"
          data-testid="photo-trace-stitch-add-btn"
          disabled={phase3.stitchBusy}
          title="Select 2 or more overlapping photos with fiducial tags"
          onClick={() => {
            phase3.stitchInputRef.current?.click();
          }}
        >
          + Add shots
        </button>
        <button
          type="button"
          className="ptr-btn"
          data-testid="photo-trace-stitch-current-btn"
          disabled={!currentPhoto || phase3.stitchBusy}
          title={currentPhoto ? 'Append the current photo to stitch queue' : 'Open a photo first'}
          onClick={() => {
            void phase3.addCurrentPhotoShot(currentPhoto);
          }}
        >
          Use current
        </button>
      </div>
      <input
        ref={phase3.stitchInputRef}
        type="file"
        accept="image/*"
        multiple
        hidden
        data-testid="photo-trace-stitch-file-input"
        onChange={(event) => {
          if (event.target.files && event.target.files.length > 0) {
            void phase3.addStitchFiles(event.target.files);
          }
          event.target.value = '';
        }}
      />
      <StitchShotList shots={phase3.stitchShots} onRemove={phase3.removeStitchShot} />
      <StitchActionRow phase3={phase3} />
      {phase3.stitchSummary ? (
        <div className="ptr-meta" data-testid="photo-trace-stitch-readout">
          Shared tags:{' '}
          {phase3.stitchSummary.sharedMarkerIds.map((id) => `#${String(id)}`).join(', ') ||
            'layout'}{' '}
          | {phase3.stitchSummary.widthMm.toFixed(1)}×{phase3.stitchSummary.heightMm.toFixed(1)} mm
          (RMS {phase3.stitchSummary.stitchRmsMm.toFixed(2)} mm)
        </div>
      ) : null}
    </div>
  );
}
