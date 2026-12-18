import { useEffect, useRef, type ChangeEvent, type ReactElement } from 'react';
import {
  computeDepthMapStats,
  type DepthChannelMode,
  type DepthMapBuffer,
  type DepthMapSettings,
} from '@3da/mesh';
import {
  exportDepthMapPng,
  renderDepthMapToCanvas,
  type LoadedReliefImage,
} from '../meshReliefImageIO';

export type MeshReliefDepthSectionProps = {
  readonly image: LoadedReliefImage | null;
  readonly settings: DepthMapSettings;
  readonly depth: DepthMapBuffer | null;
  readonly busy: boolean;
  readonly statusMessage: string | null;
  readonly onPickImageFile: (file: File) => void;
  readonly onChangeSettings: (patch: Partial<DepthMapSettings>) => void;
  readonly onStatusMessage: (msg: string) => void;
  readonly onNextStep: () => void;
};

const CHANNELS: readonly { readonly id: DepthChannelMode; readonly label: string }[] = [
  { id: 'luma', label: 'Luma (BT.709)' },
  { id: 'red', label: 'Red Channel' },
  { id: 'green', label: 'Green Channel' },
  { id: 'blue', label: 'Blue Channel' },
  { id: 'custom', label: 'Custom RGB Weights' },
];

function clampFloat(raw: string, min: number, max: number, fallback: number): number {
  const n = Number.parseFloat(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function DepthNumberRow(props: {
  readonly label: string;
  readonly testId: string;
  readonly value: number;
  readonly min: number;
  readonly max: number;
  readonly step: number;
  readonly onChange: (n: number) => void;
}): ReactElement {
  return (
    <div className="mesh-panel__row">
      <span>{props.label}</span>
      <input
        type="number"
        min={props.min}
        max={props.max}
        step={props.step}
        className="mesh-panel__input"
        data-testid={props.testId}
        value={props.value}
        onChange={(e) => {
          props.onChange(clampFloat(e.target.value, props.min, props.max, props.value));
        }}
      />
    </div>
  );
}

function CustomWeightsRows(props: {
  readonly settings: DepthMapSettings;
  readonly onChange: (patch: Partial<DepthMapSettings>) => void;
}): ReactElement {
  const { settings, onChange } = props;
  return (
    <div className="mesh-relief__weights" data-testid="mesh-relief-custom-weights">
      <DepthNumberRow
        label="Red wt"
        testId="mesh-relief-weight-r"
        value={settings.weightR}
        min={-2}
        max={2}
        step={0.05}
        onChange={(weightR) => {
          onChange({ weightR });
        }}
      />
      <DepthNumberRow
        label="Green wt"
        testId="mesh-relief-weight-g"
        value={settings.weightG}
        min={-2}
        max={2}
        step={0.05}
        onChange={(weightG) => {
          onChange({ weightG });
        }}
      />
      <DepthNumberRow
        label="Blue wt"
        testId="mesh-relief-weight-b"
        value={settings.weightB}
        min={-2}
        max={2}
        step={0.05}
        onChange={(weightB) => {
          onChange({ weightB });
        }}
      />
    </div>
  );
}

function DepthPreviewBlock(props: {
  readonly depth: DepthMapBuffer | null;
  readonly image: LoadedReliefImage | null;
}): ReactElement | null {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    if (canvasRef.current && props.depth) renderDepthMapToCanvas(canvasRef.current, props.depth);
  }, [props.depth]);
  if (!props.depth) return null;
  const stats = computeDepthMapStats(props.depth);
  return (
    <div className="mesh-relief__preview-box">
      <canvas
        ref={canvasRef}
        className="mesh-relief__canvas"
        data-testid="mesh-relief-depth-canvas"
      />
      <div className="mesh-relief__range" data-testid="mesh-relief-depth-stats">
        <span>Min {Math.round(stats.min * 100)}%</span>
        <span>Mean {Math.round(stats.mean * 100)}%</span>
        <span>Max {Math.round(stats.max * 100)}%</span>
      </div>
    </div>
  );
}

function DepthFilterRows(props: {
  readonly settings: DepthMapSettings;
  readonly onChange: (patch: Partial<DepthMapSettings>) => void;
}): ReactElement {
  const { settings, onChange } = props;
  return (
    <>
      <DepthNumberRow
        label="Brightness (-1..1)"
        testId="mesh-relief-brightness"
        value={settings.brightness}
        min={-1}
        max={1}
        step={0.05}
        onChange={(brightness) => {
          onChange({ brightness });
        }}
      />
      <DepthNumberRow
        label="Contrast (-1..1)"
        testId="mesh-relief-contrast"
        value={settings.contrast}
        min={-1}
        max={1}
        step={0.05}
        onChange={(contrast) => {
          onChange({ contrast });
        }}
      />
      <DepthNumberRow
        label="Gamma (0.2..3)"
        testId="mesh-relief-gamma"
        value={settings.gamma}
        min={0.2}
        max={3}
        step={0.05}
        onChange={(gamma) => {
          onChange({ gamma });
        }}
      />
      <DepthNumberRow
        label="Blur (px)"
        testId="mesh-relief-blur"
        value={settings.blurRadiusPx}
        min={0}
        max={8}
        step={0.5}
        onChange={(blurRadiusPx) => {
          onChange({ blurRadiusPx });
        }}
      />
      <DepthNumberRow
        label="Edge / Detail"
        testId="mesh-relief-detail"
        value={settings.detailBoost}
        min={0}
        max={2}
        step={0.05}
        onChange={(detailBoost) => {
          onChange({ detailBoost });
        }}
      />
    </>
  );
}

function DepthImportHeader(props: {
  readonly image: LoadedReliefImage | null;
  readonly busy: boolean;
  readonly onPickImageFile: (file: File) => void;
}): ReactElement {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const onFileChange = (e: ChangeEvent<HTMLInputElement>): void => {
    const file = e.target.files?.[0];
    if (file) props.onPickImageFile(file);
    e.target.value = '';
  };
  return (
    <>
      <input
        ref={fileRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
        className="mesh-relief__hidden-file"
        data-testid="mesh-relief-file-input"
        onChange={onFileChange}
      />
      <div className="mesh-panel__actions">
        <button
          type="button"
          className="mesh-panel__btn mesh-panel__btn--primary"
          data-testid="mesh-relief-import-btn"
          disabled={props.busy}
          onClick={() => {
            fileRef.current?.click();
          }}
        >
          {props.image ? 'Replace Image…' : 'Import PNG / JPG / WebP…'}
        </button>
      </div>
      {props.image ? (
        <div className="mesh-panel__stats" data-testid="mesh-relief-image-info">
          <span className="mesh-relief__fname">{props.image.fileName}</span>
          <b>
            {props.image.naturalWidth} × {props.image.naturalHeight}
          </b>
        </div>
      ) : (
        <p className="mesh-panel__desc">
          Load a color or grayscale image. Bright pixels carve highest unless Inverted.
        </p>
      )}
    </>
  );
}

export function MeshReliefDepthSection(props: MeshReliefDepthSectionProps): ReactElement {
  const { image, settings, depth, busy, onPickImageFile, onChangeSettings, onStatusMessage } =
    props;
  return (
    <>
      <DepthImportHeader image={image} busy={busy} onPickImageFile={onPickImageFile} />
      <DepthPreviewBlock depth={depth} image={image} />
      <div className="mesh-panel__row">
        <span>Channel</span>
        <select
          className="mesh-panel__select"
          data-testid="mesh-relief-channel"
          value={settings.channel}
          onChange={(e) => {
            onChangeSettings({ channel: e.target.value as DepthChannelMode });
          }}
        >
          {CHANNELS.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label}
            </option>
          ))}
        </select>
      </div>
      {settings.channel === 'custom' ? (
        <CustomWeightsRows settings={settings} onChange={onChangeSettings} />
      ) : null}
      <div className="mesh-panel__row">
        <span>Polarity</span>
        <button
          type="button"
          className={`mesh-panel__segbtn${settings.invert ? ' mesh-panel__segbtn--active' : ''}`}
          data-testid="mesh-relief-invert"
          aria-pressed={settings.invert}
          onClick={() => {
            onChangeSettings({ invert: !settings.invert });
          }}
        >
          {settings.invert ? 'Inverted (Dark = High)' : 'Normal (Light = High)'}
        </button>
      </div>
      <DepthFilterRows settings={settings} onChange={onChangeSettings} />
      {props.statusMessage ? (
        <div className="mesh-panel__stats" data-testid="mesh-relief-status">
          {props.statusMessage}
        </div>
      ) : null}
      <div className="mesh-panel__actions">
        <button
          type="button"
          className="mesh-panel__btn"
          data-testid="mesh-relief-export-png"
          disabled={!depth}
          onClick={() => {
            if (!depth) return;
            void exportDepthMapPng(depth, image?.fileName ?? 'relief').then(
              (name) => {
                onStatusMessage(`Exported ${name}`);
              },
              () => {
                onStatusMessage('Could not export depth PNG.');
              },
            );
          }}
        >
          Export PNG
        </button>
        <button
          type="button"
          className="mesh-panel__btn mesh-panel__btn--primary"
          data-testid="mesh-relief-next-step"
          disabled={!depth}
          onClick={props.onNextStep}
        >
          3D Mesh & CAM →
        </button>
      </div>
    </>
  );
}
