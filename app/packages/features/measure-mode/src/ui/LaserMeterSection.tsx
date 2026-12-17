import { useEffect, useRef, useState, type ReactElement } from 'react';
import {
  bluetoothLaserSupported,
  connectLaserMeter,
  type LaserMeterConnection,
  type LaserReading,
} from '../bluetoothLaser';
import type { MeasureHostPorts } from '../hostPorts';
import type { MeasureStore } from '../measureStore';
import './measurePhase3.css';

export type LaserMeterSectionProps = {
  readonly store: MeasureStore;
  readonly ports?: MeasureHostPorts | undefined;
  readonly onToast: (text: string, tone?: 'success' | 'warn') => void;
};

function LaserReadingCard(props: {
  readonly reading: LaserReading;
  readonly hasPorts: boolean;
  readonly onSendParam: () => void;
}): ReactElement {
  const { reading, hasPorts, onSendParam } = props;
  return (
    <div className="meas-p3-badge meas-p3-badge--match" data-testid="measure-laser-reading">
      <div>
        {reading.valueMm.toFixed(2)} mm ({reading.protocol})
      </div>
      {hasPorts ? (
        <button
          type="button"
          className="meas-btn"
          data-testid="measure-laser-send-param"
          onClick={onSendParam}
        >
          To Params
        </button>
      ) : null}
    </div>
  );
}

function LaserMeterBody(props: {
  readonly status: string;
  readonly supported: boolean;
  readonly connected: boolean;
  readonly latest: LaserReading | null;
  readonly hasPorts: boolean;
  readonly onToggleConnect: () => void;
  readonly onUseAsScale: () => void;
  readonly onSendParam: () => void;
}): ReactElement {
  const {
    status,
    supported,
    connected,
    latest,
    hasPorts,
    onToggleConnect,
    onUseAsScale,
    onSendParam,
  } = props;
  return (
    <div className="meas-subcard__body">
      <p className="meas-hint" data-testid="measure-laser-status">
        {status}
      </p>
      <div className="meas-actions">
        <button
          type="button"
          className={`meas-btn${connected ? ' meas-btn--on' : ''}`}
          data-testid="measure-laser-connect"
          disabled={!supported}
          title={
            supported
              ? 'Pair a Web Bluetooth laser meter'
              : 'Web Bluetooth requires Chrome desktop or Android over HTTPS'
          }
          onClick={onToggleConnect}
        >
          {connected ? 'Disconnect' : 'Connect laser'}
        </button>
        <button
          type="button"
          className="meas-btn"
          data-testid="measure-laser-use-scale"
          disabled={!latest}
          title={latest ? 'Apply latest laser reading as Known length' : 'No laser reading yet'}
          onClick={onUseAsScale}
        >
          Use as scale
        </button>
      </div>
      {latest ? (
        <LaserReadingCard reading={latest} hasPorts={hasPorts} onSendParam={onSendParam} />
      ) : null}
    </div>
  );
}

function applyLaserScale(
  store: MeasureStore,
  latest: LaserReading | null,
  onToast: (text: string, tone?: 'success' | 'warn') => void,
): void {
  if (!latest) return;
  store.update((s) => ({
    ...s,
    step: 'calibrate',
    calMethod: 'two-point',
    knownMm: Number(latest.valueMm.toFixed(2)),
    status: `Known length set from laser: ${latest.valueMm.toFixed(2)} mm`,
  }));
  onToast(`Known length set to ${latest.valueMm.toFixed(2)} mm`, 'success');
}

async function pairLaserMeter(
  store: MeasureStore,
  setStatus: (text: string) => void,
  onReading: (reading: LaserReading) => void,
  onToast: (text: string, tone?: 'success' | 'warn') => void,
): Promise<LaserMeterConnection | null> {
  try {
    return await connectLaserMeter((r) => {
      onReading(r);
      store.update((s) => ({
        ...s,
        status: `Laser reading: ${r.valueMm.toFixed(2)} mm (${r.deviceName})`,
      }));
    }, setStatus);
  } catch {
    setStatus('Bluetooth pairing cancelled or failed.');
    onToast('Bluetooth laser pairing cancelled or failed.', 'warn');
    return null;
  }
}

/** Web Bluetooth laser distance meter pairing and live mm feed (Chrome desktop & Android). */
export function LaserMeterSection(props: LaserMeterSectionProps): ReactElement {
  const { store, ports, onToast } = props;
  const [open, setOpen] = useState(false);
  const [conn, setConn] = useState<LaserMeterConnection | null>(null);
  const [status, setStatus] = useState<string>(() =>
    bluetoothLaserSupported()
      ? 'Ready to pair BLE laser meter.'
      : 'Web Bluetooth unavailable here; enter known length manually.',
  );
  const [readings, setReadings] = useState<readonly LaserReading[]>([]);
  const connRef = useRef<LaserMeterConnection | null>(null);
  const supported = bluetoothLaserSupported();

  useEffect(() => () => connRef.current?.disconnect(), []);

  const toggleConnect = async (): Promise<void> => {
    if (connRef.current) {
      connRef.current.disconnect();
      connRef.current = null;
      setConn(null);
      return;
    }
    const next = await pairLaserMeter(
      store,
      setStatus,
      (r) => {
        setReadings((prev) => [r, ...prev].slice(0, 8));
      },
      onToast,
    );
    if (next) {
      connRef.current = next;
      setConn(next);
    }
  };

  const latest = readings[0] ?? null;
  const applyAsScale = (): void => {
    applyLaserScale(store, latest, onToast);
  };

  return (
    <div className="meas-subcard" data-testid="measure-laser-section">
      <button
        type="button"
        className="meas-btn"
        data-testid="measure-laser-toggle"
        onClick={() => {
          setOpen((v) => !v);
        }}
      >
        {open ? 'Hide laser meter' : 'Laser meter (BLE)...'}
      </button>
      {open ? (
        <LaserMeterBody
          status={status}
          supported={supported}
          connected={Boolean(conn)}
          latest={latest}
          hasPorts={Boolean(ports)}
          onToggleConnect={() => {
            void toggleConnect();
          }}
          onUseAsScale={applyAsScale}
          onSendParam={() => {
            if (!ports || !latest) return;
            const name = `laser_${latest.id.toString()}`;
            ports.params.set(name, latest.valueMm);
            onToast(`Saved ${name} = ${latest.valueMm.toFixed(2)} mm`, 'success');
          }}
        />
      ) : null}
    </div>
  );
}
