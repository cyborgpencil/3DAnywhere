import { useEffect, useRef, useState, type CSSProperties, type ReactElement } from 'react';
import type { PhotoCalibration } from '../../../photo-calibration/src/index';
import { downloadBlob } from '../downloadBlob';
import {
  buildCsv,
  buildDxf,
  buildJson,
  buildSvg,
  exportableRows,
  exportFileName,
} from '../exportMeasurements';
import { exportPng } from '../exportPng';
import type { MeasurePhoto, MeasureSnap, MeasureUnit } from '../measureTypes';
import type { ResultRow } from './resultFormat';

export type MeasureExportMenuProps = {
  readonly rows: readonly ResultRow[];
  readonly photo: MeasurePhoto | null;
  readonly calibration: PhotoCalibration | null;
  readonly unit: MeasureUnit;
  readonly snap: MeasureSnap;
  readonly onToast: (text: string, tone?: 'success' | 'warn') => void;
};

type ExportKind = 'png' | 'csv' | 'json' | 'svg' | 'dxf';

const ITEMS: readonly { readonly kind: ExportKind; readonly label: string }[] = [
  { kind: 'png', label: 'PNG (annotated)' },
  { kind: 'csv', label: 'CSV' },
  { kind: 'json', label: 'JSON' },
  { kind: 'svg', label: 'SVG' },
  { kind: 'dxf', label: 'DXF' },
];

const MIME: Readonly<Record<Exclude<ExportKind, 'png'>, string>> = {
  csv: 'text/csv;charset=utf-8',
  json: 'application/json',
  svg: 'image/svg+xml',
  dxf: 'application/dxf',
};

const WRAP_STYLE: CSSProperties = { position: 'relative', display: 'inline-block' };
const MENU_STYLE: CSSProperties = {
  position: 'absolute',
  bottom: '100%',
  left: 0,
  zIndex: 20,
  display: 'flex',
  flexDirection: 'column',
  gap: 2,
  minWidth: 160,
  marginBottom: 4,
  padding: 4,
  border: '1px solid var(--color-line)',
  borderRadius: 6,
  background: 'var(--color-panel-2, #2f3439)',
};

/** Builds the file for one export kind. */
async function makeBlob(kind: ExportKind, props: MeasureExportMenuProps): Promise<Blob> {
  const { rows, photo, calibration, unit, snap } = props;
  if (!photo || !calibration) throw new Error('No photo or scale');
  if (kind === 'png') return exportPng(photo, rows, calibration, unit, snap);
  const labels = { unit, snap };
  const size = { width: photo.width, height: photo.height };
  const meta = { photo: { label: photo.label, ...size }, calibration, unit, snap };
  const text = {
    csv: () => buildCsv(rows, unit, snap),
    json: () => buildJson(rows, meta),
    svg: () => buildSvg(rows, size, calibration, labels),
    dxf: () => buildDxf(rows, calibration, labels),
  }[kind]();
  return new Blob([text], { type: MIME[kind] });
}

function disabledReason(props: MeasureExportMenuProps): string | null {
  if (exportableRows(props.rows).length === 0) return 'Save a measurement first';
  if (!props.photo || !props.calibration) return 'Open a photo and set its scale first';
  return null;
}

/** The `Export` button with its PNG / CSV / JSON / SVG / DXF menu. */
export function MeasureExportMenu(props: MeasureExportMenuProps): ReactElement {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const reason = disabledReason(props);

  useEffect(() => {
    if (!open) return;
    const onDown = (event: Event): void => {
      if (event.target instanceof Node && !wrapRef.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    return () => {
      document.removeEventListener('pointerdown', onDown);
    };
  }, [open]);

  const run = (kind: ExportKind): void => {
    setOpen(false);
    const name = exportFileName(props.photo?.label ?? '', kind);
    makeBlob(kind, props).then(
      (blob) => {
        downloadBlob(name, blob);
        props.onToast(`Exported ${name}`, 'success');
      },
      () => {
        props.onToast('Export failed', 'warn');
      },
    );
  };

  return (
    <div
      ref={wrapRef}
      style={WRAP_STYLE}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && open) {
          event.stopPropagation();
          setOpen(false);
        }
      }}
    >
      <button
        type="button"
        className="meas-btn"
        data-testid="measure-export"
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={reason !== null}
        title={reason ?? 'Export the measurements'}
        onClick={() => {
          setOpen((v) => !v);
        }}
      >
        Export
      </button>
      {open && reason === null ? (
        <div role="menu" aria-label="Export measurements" style={MENU_STYLE}>
          {ITEMS.map((item) => (
            <button
              key={item.kind}
              type="button"
              role="menuitem"
              className="meas-btn"
              data-testid={`measure-export-${item.kind}`}
              onClick={() => {
                run(item.kind);
              }}
            >
              {item.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
