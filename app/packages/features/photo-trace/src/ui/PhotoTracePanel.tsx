import type { ReactElement } from 'react';
import { PHOTO_TRACE_SHEET_PRESETS } from '../photoTraceCalibrate';
import type { PhotoTraceSheetPresetId } from '../photoTraceTypes';
import { TraceControlsSection } from './PhotoTraceControls';
import { PhotoTraceKitsSection } from './PhotoTraceKitsSection';
import { PhotoTraceParallaxFields } from './PhotoTraceParallaxFields';
import { PhotoTraceStitchSection } from './PhotoTraceStitchSection';
import type { PhotoTraceSessionApi } from './usePhotoTraceSession';

function PhotoCaptureSection({
  session,
}: {
  readonly session: PhotoTraceSessionApi;
}): ReactElement {
  return (
    <>
      <h3 className="ptr-step">1 Photo</h3>
      <div className="ptr-row">
        <button
          type="button"
          className="ptr-btn"
          data-testid="photo-trace-camera-btn"
          disabled={!session.canUseCamera}
          title={
            session.canUseCamera ? 'Start device camera' : 'Camera unavailable in this browser'
          }
          onClick={() => {
            void session.startCamera();
          }}
        >
          Camera
        </button>
        <button
          type="button"
          className="ptr-btn ptr-btn--primary"
          data-testid="photo-trace-open-btn"
          title="Import a photo file (PNG, JPG, WebP)"
          onClick={() => {
            session.fileInputRef.current?.click();
          }}
        >
          Open photo
        </button>
        <button
          type="button"
          className="ptr-btn"
          data-testid="photo-trace-freeze-btn"
          disabled={!session.cameraOn}
          title={session.cameraOn ? 'Capture live camera frame' : 'Start camera first'}
          onClick={session.captureCameraFrame}
        >
          Freeze
        </button>
      </div>
      <input
        ref={session.fileInputRef}
        type="file"
        accept="image/*"
        hidden
        data-testid="photo-trace-file-input"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void session.loadPhotoFile(file);
          event.target.value = '';
        }}
      />
    </>
  );
}

function FiducialCalControls({
  session,
}: {
  readonly session: PhotoTraceSessionApi;
}): ReactElement {
  return (
    <>
      <label className="ptr-field">
        <span>Marker sheet</span>
        <select
          className="ptr-select"
          data-testid="photo-trace-sheet-select"
          value={session.presetId === 'letter' ? 'letter' : 'a4'}
          onChange={(e) => {
            session.setPresetId(e.target.value as PhotoTraceSheetPresetId);
          }}
        >
          <option value="a4">A4 (210 × 297 mm)</option>
          <option value="letter">Letter (215.9 × 279.4 mm)</option>
        </select>
      </label>
      <div className="ptr-row">
        <button
          type="button"
          className="ptr-btn ptr-btn--primary"
          data-testid="photo-trace-detect-btn"
          disabled={!session.photo || session.busy}
          title={session.photo ? 'Detect 4 corner markers' : 'Open a photo first'}
          onClick={() => {
            void session.detectMarkers();
          }}
        >
          {session.busy ? 'Detecting…' : 'Detect markers'}
        </button>
        <button
          type="button"
          className="ptr-btn"
          data-testid="photo-trace-print-sheet-btn"
          title="Download printable SVG marker sheet"
          onClick={() => {
            session.downloadSheetSvg(session.presetId === 'letter' ? 'letter' : 'a4');
          }}
        >
          Print sheet…
        </button>
      </div>
    </>
  );
}

function CustomQuadSizeFields({
  session,
}: {
  readonly session: PhotoTraceSessionApi;
}): ReactElement {
  return (
    <div className="ptr-grid2">
      <label className="ptr-field">
        <span>Width (mm)</span>
        <input
          className="ptr-input"
          type="number"
          min={1}
          step={0.5}
          data-testid="photo-trace-custom-w"
          value={session.customWidthMm}
          onChange={(e) => {
            session.setCustomWidthMm(Number(e.target.value));
          }}
        />
      </label>
      <label className="ptr-field">
        <span>Height (mm)</span>
        <input
          className="ptr-input"
          type="number"
          min={1}
          step={0.5}
          data-testid="photo-trace-custom-h"
          value={session.customHeightMm}
          onChange={(e) => {
            session.setCustomHeightMm(Number(e.target.value));
          }}
        />
      </label>
    </div>
  );
}

function QuadCalControls({ session }: { readonly session: PhotoTraceSessionApi }): ReactElement {
  return (
    <>
      <label className="ptr-field">
        <span>Target size</span>
        <select
          className="ptr-select"
          data-testid="photo-trace-preset-select"
          value={session.presetId}
          onChange={(e) => {
            session.setPresetId(e.target.value as PhotoTraceSheetPresetId);
          }}
        >
          {PHOTO_TRACE_SHEET_PRESETS.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </select>
      </label>
      {session.presetId === 'custom' ? <CustomQuadSizeFields session={session} /> : null}
      <div className="ptr-row">
        <button
          type="button"
          className="ptr-btn"
          data-testid="photo-trace-apply-cal-btn"
          disabled={session.quadPoints.length < 4}
          title={
            session.quadPoints.length < 4 ? 'Click 4 corners on photo first' : 'Recompute quad'
          }
          onClick={session.applyManualCalibration}
        >
          Apply 4 corners ({String(session.quadPoints.length)}/4)
        </button>
        <button
          type="button"
          className="ptr-btn"
          data-testid="photo-trace-clear-pts-btn"
          onClick={session.clearPickedPoints}
        >
          Clear
        </button>
      </div>
    </>
  );
}

function ScaleBarCalControls({
  session,
}: {
  readonly session: PhotoTraceSessionApi;
}): ReactElement {
  return (
    <>
      <label className="ptr-field">
        <span>Known length (mm)</span>
        <input
          className="ptr-input"
          type="number"
          min={0.5}
          step={0.5}
          data-testid="photo-trace-known-mm"
          value={session.scaleKnownMm}
          onChange={(e) => {
            session.setScaleKnownMm(Number(e.target.value));
          }}
        />
      </label>
      <div className="ptr-row">
        <button
          type="button"
          className="ptr-btn ptr-btn--primary"
          data-testid="photo-trace-set-scale-btn"
          disabled={session.scalePoints.length < 2}
          title={session.scalePoints.length < 2 ? 'Click 2 points on photo first' : 'Set 1:1 scale'}
          onClick={session.applyManualCalibration}
        >
          Set scale ({String(session.scalePoints.length)}/2)
        </button>
        <button
          type="button"
          className="ptr-btn"
          data-testid="photo-trace-clear-pts-btn"
          onClick={session.clearPickedPoints}
        >
          Clear
        </button>
      </div>
    </>
  );
}

function CalibrateSection({ session }: { readonly session: PhotoTraceSessionApi }): ReactElement {
  const cal = session.calibration;
  return (
    <>
      <h3 className="ptr-step">2 Calibrate</h3>
      <div className="ptr-row">
        {(
          [
            ['fiducial', 'Markers', 'photo-trace-method-fiducial'],
            ['manual-quad', '4 Corners', 'photo-trace-method-quad'],
            ['scale-bar', 'Scale bar', 'photo-trace-method-scale'],
          ] as const
        ).map(([id, label, testId]) => (
          <button
            key={id}
            type="button"
            className={`ptr-btn${session.calMethod === id ? ' ptr-btn--active' : ''}`}
            data-testid={testId}
            onClick={() => {
              session.setCalMethod(id);
            }}
          >
            {label}
          </button>
        ))}
      </div>

      {session.calMethod === 'fiducial' ? <FiducialCalControls session={session} /> : null}
      {session.calMethod === 'manual-quad' ? <QuadCalControls session={session} /> : null}
      {session.calMethod === 'scale-bar' ? <ScaleBarCalControls session={session} /> : null}

      <PhotoTraceParallaxFields params={session.params} updateParams={session.updateParams} />
      <PhotoTraceKitsSection phase3={session.phase3} />
      <PhotoTraceStitchSection phase3={session.phase3} currentPhoto={session.photo} />

      <button
        type="button"
        className="ptr-btn ptr-btn--primary"
        style={{ width: '100%' }}
        data-testid="photo-trace-rectify-btn"
        disabled={!session.photo || !cal}
        title={cal ? 'Warp photo to 1:1 mm and trace contours' : 'Calibrate the photo scale first'}
        onClick={session.rectifyNow}
      >
        Rectify to 1:1 mm
      </button>

      <div className="ptr-readout" data-testid="photo-trace-scale-readout">
        {cal ? (
          <>
            <strong>{cal.label}</strong>
            <div>
              Scale: {cal.mmPerPx.toFixed(4)} mm/px | RMS: {cal.residualRmsPx.toFixed(2)} px
            </div>
            <div>Est. 100 mm error: ±{cal.confidenceMm.toFixed(2)} mm</div>
          </>
        ) : (
          <span>No calibration yet.</span>
        )}
      </div>
    </>
  );
}

export function PhotoTracePanel({
  session,
  onAddToDraw,
  onExportSvg,
  onClose,
}: {
  readonly session: PhotoTraceSessionApi;
  readonly onAddToDraw: () => void;
  readonly onExportSvg: () => void;
  readonly onClose: () => void;
}): ReactElement {
  return (
    <aside
      className="ptr-panel"
      data-testid="photo-trace-panel"
      role="dialog"
      aria-label="Photo Trace"
    >
      <div className="ptr-hd">
        <h2 className="ptr-title">Photo Trace</h2>
        <span className="ptr-badge">
          {session.step === 'trace' ? '1:1 Trace' : '1:1 Calibrate'}
        </span>
      </div>
      {session.step === 'calibrate' ? (
        <>
          <PhotoCaptureSection session={session} />
          <CalibrateSection session={session} />
        </>
      ) : (
        <TraceControlsSection
          session={session}
          onAddToDraw={onAddToDraw}
          onExportSvg={onExportSvg}
        />
      )}
      <button
        type="button"
        className="ptr-btn"
        style={{ width: '100%', marginTop: 8 }}
        data-testid="photo-trace-close-btn"
        title="Close Photo Trace (Esc)"
        onClick={onClose}
      >
        Close (Esc)
      </button>
    </aside>
  );
}
