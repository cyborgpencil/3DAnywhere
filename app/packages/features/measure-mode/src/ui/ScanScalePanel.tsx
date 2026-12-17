import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import type { Point2 } from '../../../photo-calibration/src/index';
import type { MeasureHostPorts, ScanInfo, ScanPointData } from '../hostPorts';

export type ScanScalePanelProps = {
  readonly ports: MeasureHostPorts | undefined;
  readonly lastMeasureMm: number | null;
  readonly onToast: (text: string, tone?: 'success' | 'warn') => void;
};

type AxisPlane = 'xy' | 'xz' | 'yz';
type Bounds2D = {
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
};

function projectPoint(positions: Float32Array, idx: number, plane: AxisPlane): Point2 {
  const x = positions[idx * 3] ?? 0;
  const y = positions[idx * 3 + 1] ?? 0;
  const z = positions[idx * 3 + 2] ?? 0;
  if (plane === 'xz') return { x, y: -z };
  if (plane === 'yz') return { x: y, y: -z };
  return { x, y: -y };
}

function projectBounds(positions: Float32Array, plane: AxisPlane): Bounds2D {
  const count = Math.floor(positions.length / 3);
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  const step = Math.max(1, Math.floor(count / 4000));
  for (let i = 0; i < count; i += step) {
    const p = projectPoint(positions, i, plane);
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y);
    maxY = Math.max(maxY, p.y);
  }
  return Number.isFinite(minX)
    ? { minX, maxX, minY, maxY }
    : { minX: -10, maxX: 10, minY: -10, maxY: 10 };
}

function snapToNearestVertex(
  positions: Float32Array,
  plane: AxisPlane,
  worldTarget: Point2,
): Point2 {
  const count = Math.floor(positions.length / 3);
  if (count === 0) return worldTarget;
  const step = Math.max(1, Math.floor(count / 4000));
  let best = worldTarget;
  let bestD = Infinity;
  for (let i = 0; i < count; i += step) {
    const p = projectPoint(positions, i, plane);
    const d = (p.x - worldTarget.x) ** 2 + (p.y - worldTarget.y) ** 2;
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  return best;
}

function computeViewportFit(w: number, h: number, bounds: Bounds2D) {
  const spanX = Math.max(1e-6, bounds.maxX - bounds.minX);
  const spanY = Math.max(1e-6, bounds.maxY - bounds.minY);
  const pad = 12;
  const scale = Math.min((w - pad * 2) / spanX, (h - pad * 2) / spanY);
  const ox = (w - spanX * scale) * 0.5 - bounds.minX * scale;
  const oy = (h - spanY * scale) * 0.5 - bounds.minY * scale;
  return { scale, ox, oy };
}

function drawScanPreview(
  canvas: HTMLCanvasElement,
  data: ScanPointData,
  bounds: Bounds2D,
  plane: AxisPlane,
  picks: readonly Point2[],
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const { width: w, height: h } = canvas;
  ctx.fillStyle = '#0c0d0f';
  ctx.fillRect(0, 0, w, h);
  const { scale, ox, oy } = computeViewportFit(w, h, bounds);
  const count = Math.floor(data.positions.length / 3);
  const step = Math.max(1, Math.floor(count / 3500));
  ctx.fillStyle = '#94a3b8';
  for (let i = 0; i < count; i += step) {
    const p = projectPoint(data.positions, i, plane);
    ctx.fillRect(ox + p.x * scale, oy + p.y * scale, 2, 2);
  }
  if (picks.length === 2 && picks[0] && picks[1]) {
    ctx.strokeStyle = '#22d3c5';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(ox + picks[0].x * scale, oy + picks[0].y * scale);
    ctx.lineTo(ox + picks[1].x * scale, oy + picks[1].y * scale);
    ctx.stroke();
  }
  ctx.fillStyle = '#ff9f1c';
  for (const p of picks) {
    ctx.beginPath();
    ctx.arc(ox + p.x * scale, oy + p.y * scale, 4, 0, Math.PI * 2);
    ctx.fill();
  }
}

function ScanScaleFooter(props: {
  readonly picksCount: number;
  readonly rawSpan: number | null;
  readonly trueMm: string;
  readonly lastMeasureMm: number | null;
  readonly onTrueMmChange: (v: string) => void;
  readonly onUseLast: () => void;
  readonly onApply: () => void;
}): ReactElement {
  const { picksCount, rawSpan, trueMm, lastMeasureMm, onTrueMmChange, onUseLast, onApply } = props;
  return (
    <>
      <p className="meas-hint" data-testid="measure-scan-raw">
        {rawSpan !== null
          ? `Raw span: ${rawSpan.toFixed(2)} units`
          : `Tap 2 points on scan (${picksCount.toString()}/2)`}
      </p>
      <label className="meas-row">
        True distance (mm)
        <input
          type="number"
          min="0.01"
          step="0.1"
          className="meas-input meas-input--small"
          data-testid="measure-scan-true-mm"
          value={trueMm}
          onChange={(e) => {
            onTrueMmChange(e.target.value);
          }}
        />
      </label>
      <div className="meas-actions">
        <button
          type="button"
          className="meas-btn"
          data-testid="measure-scan-use-last"
          disabled={lastMeasureMm === null}
          onClick={onUseLast}
        >
          Use last
        </button>
        <button
          type="button"
          className="meas-btn meas-btn--primary"
          data-testid="measure-scan-apply"
          disabled={rawSpan === null || !(Number(trueMm) > 0)}
          onClick={onApply}
        >
          Scale 1:1
        </button>
      </div>
    </>
  );
}

function ScanScaleBody(props: {
  readonly scans: readonly ScanInfo[];
  readonly selectedId: string;
  readonly plane: AxisPlane;
  readonly picks: readonly Point2[];
  readonly rawSpan: number | null;
  readonly trueMm: string;
  readonly lastMeasureMm: number | null;
  readonly canvasRef: React.RefObject<HTMLCanvasElement | null>;
  readonly onSelectScan: (id: string) => void;
  readonly onSelectPlane: (plane: AxisPlane) => void;
  readonly onCanvasClick: (e: React.MouseEvent<HTMLCanvasElement>) => void;
  readonly onTrueMmChange: (v: string) => void;
  readonly onUseLast: () => void;
  readonly onApply: () => void;
}): ReactElement {
  const { scans, selectedId, plane, picks, canvasRef } = props;
  if (scans.length === 0) return <p className="meas-hint">Import a scan in Scan Mode first.</p>;
  return (
    <>
      <label className="meas-row">
        Scan
        <select
          className="meas-select"
          data-testid="measure-scan-select"
          value={selectedId}
          onChange={(e) => {
            props.onSelectScan(e.target.value);
          }}
        >
          {scans.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name} ({s.pointCount})
            </option>
          ))}
        </select>
      </label>
      <div className="meas-seg" role="group" aria-label="Scan view plane">
        {(['xy', 'xz', 'yz'] as const).map((ax) => (
          <button
            key={ax}
            type="button"
            data-testid={`measure-scan-plane-${ax}`}
            className={`meas-seg__btn${plane === ax ? ' meas-seg__btn--active' : ''}`}
            onClick={() => {
              props.onSelectPlane(ax);
            }}
          >
            {ax.toUpperCase()}
          </button>
        ))}
      </div>
      <canvas
        ref={canvasRef}
        width={248}
        height={130}
        className="meas-scan-canvas"
        data-testid="measure-scan-canvas"
        onClick={props.onCanvasClick}
      />
      <ScanScaleFooter
        picksCount={picks.length}
        rawSpan={props.rawSpan}
        trueMm={props.trueMm}
        lastMeasureMm={props.lastMeasureMm}
        onTrueMmChange={props.onTrueMmChange}
        onUseLast={props.onUseLast}
        onApply={props.onApply}
      />
    </>
  );
}

function useScanPanelData(ports: MeasureHostPorts | undefined, open: boolean) {
  const [scans, setScans] = useState<readonly ScanInfo[]>(() => ports?.scans.list() ?? []);
  const [selectedId, setSelectedId] = useState<string>(() => scans[0]?.id ?? '');
  const [data, setData] = useState<ScanPointData | null>(null);
  const [picks, setPicks] = useState<readonly Point2[]>([]);
  useEffect(() => {
    if (!ports) return;
    const list = ports.scans.list();
    setScans(list);
    if (list.length > 0 && !list.some((s) => s.id === selectedId)) setSelectedId(list[0]?.id ?? '');
  }, [ports, open, selectedId]);
  useEffect(() => {
    if (!open || !ports || !selectedId) {
      setData(null);
      return;
    }
    let alive = true;
    void ports.scans.points(selectedId).then((res) => {
      if (alive) {
        setData(res);
        setPicks([]);
      }
    });
    return () => {
      alive = false;
    };
  }, [open, ports, selectedId]);
  return { scans, selectedId, setSelectedId, data, setData, picks, setPicks };
}

function pickScanVertex(
  canvas: HTMLCanvasElement,
  data: ScanPointData,
  bounds: Bounds2D,
  plane: AxisPlane,
  event: React.MouseEvent<HTMLCanvasElement>,
): Point2 {
  const rect = canvas.getBoundingClientRect();
  const sx = ((event.clientX - rect.left) * canvas.width) / Math.max(1, rect.width);
  const sy = ((event.clientY - rect.top) * canvas.height) / Math.max(1, rect.height);
  const { scale, ox, oy } = computeViewportFit(canvas.width, canvas.height, bounds);
  return snapToNearestVertex(data.positions, plane, { x: (sx - ox) / scale, y: (sy - oy) / scale });
}

function applyScanScaleAction(opts: {
  readonly ports: MeasureHostPorts;
  readonly selectedId: string;
  readonly rawSpan: number | null;
  readonly trueMm: string;
  readonly onToast: ScanScalePanelProps['onToast'];
  readonly onReload: (data: ScanPointData | null) => void;
}): void {
  const target = Number(opts.trueMm);
  if (!opts.selectedId || !(opts.rawSpan && opts.rawSpan > 1e-6) || !(target > 0)) {
    opts.onToast('Pick two points on the scan and enter a positive mm value.', 'warn');
    return;
  }
  const factor = target / opts.rawSpan;
  opts.ports.scans.scale(opts.selectedId, factor);
  opts.onToast(`Scaled scan by ${factor.toFixed(4)}x to 1:1 mm`, 'success');
  void opts.ports.scans.points(opts.selectedId).then(opts.onReload);
}

/** Collapsible Scan Scale Calibration section: picks 2 points on an imported scan and scales it 1:1 mm. */
export function ScanScalePanel(props: ScanScalePanelProps): ReactElement | null {
  const { ports, lastMeasureMm, onToast } = props;
  const [open, setOpen] = useState(false);
  const [plane, setPlane] = useState<AxisPlane>('xy');
  const [trueMm, setTrueMm] = useState<string>('50');
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const { scans, selectedId, setSelectedId, data, setData, picks, setPicks } = useScanPanelData(
    ports,
    open,
  );
  const bounds = useMemo(() => (data ? projectBounds(data.positions, plane) : null), [data, plane]);

  useEffect(() => {
    if (canvasRef.current && data && bounds)
      drawScanPreview(canvasRef.current, data, bounds, plane, picks);
  }, [data, bounds, plane, picks]);

  if (!ports) return null;
  const rawSpan =
    picks.length === 2 && picks[0] && picks[1]
      ? Math.hypot(picks[1].x - picks[0].x, picks[1].y - picks[0].y)
      : null;

  return (
    <div className="meas-subcard" data-testid="measure-scan-scale">
      <button
        type="button"
        className="meas-btn"
        data-testid="measure-scan-toggle"
        aria-expanded={open}
        onClick={() => {
          setOpen((v) => !v);
        }}
      >
        {open ? 'Hide scan scale' : 'Scan scale (1:1 mm)...'}
      </button>
      {open ? (
        <div className="meas-subcard__body">
          <ScanScaleBody
            scans={scans}
            selectedId={selectedId}
            plane={plane}
            picks={picks}
            rawSpan={rawSpan}
            trueMm={trueMm}
            lastMeasureMm={lastMeasureMm}
            canvasRef={canvasRef}
            onSelectScan={setSelectedId}
            onSelectPlane={(ax) => {
              setPlane(ax);
              setPicks([]);
            }}
            onCanvasClick={(event) => {
              if (!canvasRef.current || !data || !bounds) return;
              const world = pickScanVertex(canvasRef.current, data, bounds, plane, event);
              setPicks((prev) => (prev.length >= 2 ? [world] : [...prev, world]));
            }}
            onTrueMmChange={setTrueMm}
            onUseLast={() => {
              if (lastMeasureMm !== null) setTrueMm(lastMeasureMm.toFixed(2));
            }}
            onApply={() => {
              applyScanScaleAction({
                ports,
                selectedId,
                rawSpan,
                trueMm,
                onToast,
                onReload: (res) => {
                  setData(res);
                  setPicks([]);
                },
              });
            }}
          />
        </div>
      ) : null}
    </div>
  );
}
