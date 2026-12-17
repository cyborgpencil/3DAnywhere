import { useEffect, useRef, useState, type ReactElement } from 'react';
import type { MeasureHostPorts } from '../hostPorts';
import type { MeasureStore } from '../measureStore';
import {
  createWebXrMeasureSession,
  probeWebXrArSupport,
  type LiveArReading,
  type Point3,
  type WebXrMeasureController,
  type WebXrSupportResult,
} from '../webXrAr';
import './measurePhase3.css';

export type LiveArSectionProps = {
  readonly store: MeasureStore;
  readonly ports?: MeasureHostPorts | undefined;
  readonly onToast: (text: string, tone?: 'success' | 'warn') => void;
};

function ArFallbackBox(props: {
  readonly reason: string;
  readonly onUsePhoto: () => void;
}): ReactElement {
  return (
    <div className="meas-p3-badge meas-p3-badge--warn" data-testid="measure-ar-fallback">
      <p className="meas-hint">{props.reason}</p>
      <button
        type="button"
        className="meas-btn"
        data-testid="measure-ar-photo-fallback"
        onClick={props.onUsePhoto}
      >
        Use calibrated photo
      </button>
    </div>
  );
}

function ArReadingsList(props: {
  readonly readings: readonly LiveArReading[];
  readonly hasPorts: boolean;
  readonly onUseAsScale: (mm: number) => void;
  readonly onSendParam: (r: LiveArReading) => void;
}): ReactElement | null {
  if (props.readings.length === 0) return null;
  return (
    <ul className="meas-p3-list" data-testid="measure-ar-readings">
      {props.readings.map((r) => (
        <li key={r.id} className="meas-p3-list__row">
          <span>{r.label}</span>
          <button
            type="button"
            className="meas-btn"
            data-testid="measure-ar-use-scale"
            onClick={() => {
              props.onUseAsScale(r.distanceMm);
            }}
          >
            Scale
          </button>
          {props.hasPorts ? (
            <button
              type="button"
              className="meas-btn"
              data-testid="measure-ar-send-param"
              onClick={() => {
                props.onSendParam(r);
              }}
            >
              Params
            </button>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

function ArActivePanel(props: {
  readonly reticle: Point3 | null;
  readonly pendingPt: Point3 | null;
  readonly onTap: () => void;
  readonly onStop: () => void;
}): ReactElement {
  const { reticle, pendingPt, onTap, onStop } = props;
  return (
    <div className="meas-subcard__body" data-testid="measure-ar-active">
      <p className="meas-hint" data-testid="measure-ar-reticle">
        {reticle
          ? `Reticle (${reticle.x.toFixed(2)}, ${reticle.y.toFixed(2)}, ${reticle.z.toFixed(2)}) m`
          : 'Scanning surface for AR hit-test...'}
        {pendingPt ? ' | Point 1 locked' : ''}
      </p>
      <div className="meas-actions">
        <button
          type="button"
          className="meas-btn meas-btn--primary"
          data-testid="measure-ar-tap"
          disabled={!reticle}
          onClick={onTap}
        >
          Tap point
        </button>
        <button type="button" className="meas-btn" data-testid="measure-ar-stop" onClick={onStop}>
          End AR
        </button>
      </div>
    </div>
  );
}

function LiveArBody(props: {
  readonly support: WebXrSupportResult | null;
  readonly active: boolean;
  readonly reticle: Point3 | null;
  readonly pendingPt: Point3 | null;
  readonly readings: readonly LiveArReading[];
  readonly hasPorts: boolean;
  readonly onUsePhoto: () => void;
  readonly onTap: () => void;
  readonly onStop: () => void;
  readonly onUseAsScale: (mm: number) => void;
  readonly onSendParam: (r: LiveArReading) => void;
}): ReactElement {
  const {
    support,
    active,
    reticle,
    pendingPt,
    readings,
    hasPorts,
    onUsePhoto,
    onTap,
    onStop,
    onUseAsScale,
    onSendParam,
  } = props;
  return (
    <div className="meas-subcard__body">
      {support && support.status !== 'supported' ? (
        <ArFallbackBox reason={support.reason} onUsePhoto={onUsePhoto} />
      ) : null}
      {active ? (
        <ArActivePanel reticle={reticle} pendingPt={pendingPt} onTap={onTap} onStop={onStop} />
      ) : null}
      <ArReadingsList
        readings={readings}
        hasPorts={hasPorts}
        onUseAsScale={onUseAsScale}
        onSendParam={onSendParam}
      />
    </div>
  );
}

function applyArScale(
  store: MeasureStore,
  mm: number,
  onToast: (text: string, tone?: 'success' | 'warn') => void,
): void {
  store.update((s) => ({
    ...s,
    step: 'calibrate',
    calMethod: 'two-point',
    knownMm: Number(mm.toFixed(2)),
    status: `Known length set from AR: ${mm.toFixed(2)} mm`,
  }));
  onToast(`Known length set to ${mm.toFixed(2)} mm`, 'success');
}

function sendArParam(
  ports: MeasureHostPorts | undefined,
  reading: LiveArReading,
  onToast: (text: string, tone?: 'success' | 'warn') => void,
): void {
  if (!ports) return;
  const name = `ar_span_${reading.id.toString()}`;
  ports.params.set(name, reading.distanceMm);
  onToast(`Saved ${name} = ${reading.distanceMm.toFixed(2)} mm`, 'success');
}

async function beginArSession(opts: {
  readonly store: MeasureStore;
  readonly onToast: (text: string, tone?: 'success' | 'warn') => void;
  readonly setSupport: (res: WebXrSupportResult) => void;
  readonly setReticle: (pt: Point3 | null) => void;
  readonly setPendingPt: (pt: Point3 | null) => void;
  readonly onReading: (reading: LiveArReading) => void;
  readonly onEnd: () => void;
}): Promise<WebXrMeasureController | null> {
  const probe = await probeWebXrArSupport();
  opts.setSupport(probe);
  if (probe.status !== 'supported') {
    opts.store.update((s) => ({ ...s, status: probe.reason }));
    opts.onToast(probe.reason, 'warn');
    return null;
  }
  const nav = (
    globalThis as { navigator?: { xr?: Parameters<typeof createWebXrMeasureSession>[0] } }
  ).navigator;
  return createWebXrMeasureSession(nav?.xr ?? null, {
    onReticle: opts.setReticle,
    onPendingPoint: opts.setPendingPt,
    onReading: opts.onReading,
    onStatus: (text) => {
      opts.store.update((s) => ({ ...s, status: text }));
    },
    onEnd: opts.onEnd,
  });
}

function LiveArHeader(props: {
  readonly open: boolean;
  readonly active: boolean;
  readonly onToggleOpen: () => void;
  readonly onToggleActive: () => void;
}): ReactElement {
  const { open, active, onToggleOpen, onToggleActive } = props;
  return (
    <div className="meas-p3-subhd">
      <button
        type="button"
        className="meas-seg__btn"
        data-testid="measure-ar-toggle"
        onClick={onToggleOpen}
      >
        {open ? 'Live AR (hide)' : 'Live AR (WebXR)'}
      </button>
      <button
        type="button"
        className={`meas-btn${active ? ' meas-btn--on' : ''}`}
        data-testid="measure-live-ar"
        onClick={onToggleActive}
      >
        {active ? 'End AR' : 'Live AR'}
      </button>
    </div>
  );
}

/** WebXR `immersive-ar` hit-test live tap-to-measure with graceful calibrated-photo fallback. */
export function LiveArSection(props: LiveArSectionProps): ReactElement {
  const { store, ports, onToast } = props;
  const [open, setOpen] = useState(false);
  const [support, setSupport] = useState<WebXrSupportResult | null>(null);
  const [active, setActive] = useState(false);
  const [reticle, setReticle] = useState<Point3 | null>(null);
  const [pendingPt, setPendingPt] = useState<Point3 | null>(null);
  const [readings, setReadings] = useState<readonly LiveArReading[]>([]);
  const ctrlRef = useRef<WebXrMeasureController | null>(null);

  useEffect(() => {
    let mounted = true;
    void probeWebXrArSupport().then((res) => {
      if (mounted) setSupport(res);
    });
    return () => {
      mounted = false;
      void ctrlRef.current?.stop();
    };
  }, []);

  const startAr = async (): Promise<void> => {
    setOpen(true);
    const ctrl = await beginArSession({
      store,
      onToast,
      setSupport,
      setReticle,
      setPendingPt,
      onReading: (r) => {
        setReadings((prev) => [...prev, r]);
      },
      onEnd: () => {
        ctrlRef.current = null;
        setActive(false);
      },
    });
    if (ctrl) {
      ctrlRef.current = ctrl;
      setActive(true);
    }
  };

  return (
    <div className="meas-subcard" data-testid="measure-ar-section">
      <LiveArHeader
        open={open}
        active={active}
        onToggleOpen={() => {
          setOpen((v) => !v);
        }}
        onToggleActive={() => {
          if (active) void ctrlRef.current?.stop();
          else void startAr();
        }}
      />
      {open ? (
        <LiveArBody
          support={support}
          active={active}
          reticle={reticle}
          pendingPt={pendingPt}
          readings={readings}
          hasPorts={Boolean(ports)}
          onUsePhoto={() => {
            store.command('openPhoto');
          }}
          onTap={() => ctrlRef.current?.placePoint()}
          onStop={() => {
            void ctrlRef.current?.stop();
          }}
          onUseAsScale={(mm) => {
            applyArScale(store, mm, onToast);
          }}
          onSendParam={(r) => {
            sendArParam(ports, r, onToast);
          }}
        />
      ) : null}
    </div>
  );
}
