import { useState, type ReactElement } from 'react';
import {
  CARVERA_AIR_LASER_OFFSET_MM,
  CARVERA_AIR_SWITCHES,
  CARVERA_LASER_TEST_POWER,
  CARVERA_MAX_PROBE_FEED,
  CARVERA_PROBE_CYCLES,
  buildCarveraProbeMCode,
  buildLaserCommand,
  buildPowerCommand,
  buildSleepCommand,
  buildSwitchCommand,
  emptyLaserGoggleChecklist,
  isLaserGoggleChecklistComplete,
  type CarveraLaserGoggleChecklist,
  type CarveraProbeMCode,
  type CarveraSwitchId,
} from './carveraMotion';
import { buildProbeCommand } from './carveraProtocol';
import './camMode.css';

function ProbingBox(props: {
  readonly motionOk: boolean;
  readonly onDirect: (label: string, cmd: string) => void;
}): ReactElement {
  const [cycle, setCycle] = useState<CarveraProbeMCode>('M460');
  const [feed, setFeed] = useState(80);

  return (
    <div className="cam-laser-box">
      <strong>Probing (M460-M469, max {CARVERA_MAX_PROBE_FEED} mm/min)</strong>
      <div className="dlg-row">
        <select
          aria-label="Probe cycle"
          className="cam-sel cam-sel--sm"
          data-testid="cam-v4-probe-cycle"
          value={cycle}
          onChange={(e) => {
            setCycle(e.target.value as CarveraProbeMCode);
          }}
        >
          {CARVERA_PROBE_CYCLES.map((c) => (
            <option key={c.code} value={c.code}>
              {c.label}
            </option>
          ))}
        </select>
        <input
          type="number"
          min={10}
          max={CARVERA_MAX_PROBE_FEED}
          aria-label="Probe feedrate"
          className="cam-inp cam-inp--xs"
          data-testid="cam-v4-probe-feed"
          value={feed}
          onChange={(e) => {
            const v = Number(e.target.value);
            if (Number.isFinite(v)) setFeed(Math.max(10, Math.min(CARVERA_MAX_PROBE_FEED, v)));
          }}
        />
      </div>
      <div className="cam-estop-row">
        <button
          type="button"
          className="dlg-btn cam-btn--sec"
          data-testid="cam-v4-run-probe-btn"
          disabled={!props.motionOk}
          onClick={() => {
            const cmd = buildCarveraProbeMCode(cycle, feed);
            props.onDirect(`Probe ${cmd} sent.`, cmd);
          }}
        >
          Run Probe
        </button>
        <button
          type="button"
          className="dlg-btn cam-btn--sec"
          data-testid="cam-v4-clear-level-btn"
          disabled={!props.motionOk}
          onClick={() => {
            props.onDirect('Cleared level map (M370).', buildProbeCommand('clear-level'));
          }}
        >
          Clear M370
        </button>
      </div>
    </div>
  );
}

function SwitchesBox(props: {
  readonly motionOk: boolean;
  readonly onDirect: (label: string, cmd: string) => void;
}): ReactElement {
  const [swState, setSwState] = useState<Readonly<Record<CarveraSwitchId, boolean>>>({
    powerfan: false,
    spindlefan: false,
    light: false,
    toolsensor: false,
    probecharger: false,
    extendout: false,
    beep: false,
  });

  return (
    <div className="cam-laser-box">
      <strong>Auxiliary Switches (M801-M862)</strong>
      <div className="cam-sw-grid">
        {CARVERA_AIR_SWITCHES.map((sw) => {
          const on = swState[sw.id];
          return (
            <button
              key={sw.id}
              type="button"
              className={`dlg-btn cam-btn--sec cam-btn--mini${on ? ' cam-btn--attn' : ''}`}
              data-testid={`cam-v4-sw-${sw.id}`}
              disabled={!props.motionOk}
              onClick={() => {
                const next = !on;
                setSwState((prev) => ({ ...prev, [sw.id]: next }));
                const cmd = buildSwitchCommand(sw.id, next);
                props.onDirect(`${sw.label} ${next ? 'ON' : 'OFF'} (${cmd}).`, cmd);
              }}
            >
              {sw.label} {on ? sw.onCode : sw.offCode}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function Confirm24OffBox(props: {
  readonly motionOk: boolean;
  readonly onConfirm: () => void;
  readonly onCancel: () => void;
}): ReactElement {
  return (
    <div className="cam-confirm-box" data-testid="cam-v4-pwr-24-confirm">
      <div>Confirm 24V power off (drops main motor/spindle rail).</div>
      <div className="cam-estop-row">
        <button
          type="button"
          className="dlg-btn cam-laser-stop-btn"
          data-testid="cam-v4-pwr-24-confirm-btn"
          disabled={!props.motionOk}
          onClick={props.onConfirm}
        >
          Confirm 24V Off
        </button>
        <button type="button" className="dlg-btn cam-btn--sec" onClick={props.onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}

function PowerRailsBox(props: {
  readonly motionOk: boolean;
  readonly onDirect: (label: string, cmd: string) => void;
}): ReactElement {
  const [pwr12, setPwr12] = useState(true);
  const [pwr24, setPwr24] = useState(true);
  const [confirm24Off, setConfirm24Off] = useState(false);

  return (
    <div className="cam-laser-box">
      <strong>Power Rails (12V / 24V) &amp; Sleep</strong>
      <div className="cam-estop-row" style={{ marginTop: 6 }}>
        <button
          type="button"
          className={`dlg-btn cam-btn--sec${pwr12 ? ' cam-btn--attn' : ''}`}
          data-testid="cam-v4-pwr-12-btn"
          disabled={!props.motionOk}
          onClick={() => {
            const next = !pwr12;
            setPwr12(next);
            props.onDirect(`12V ${next ? 'on' : 'off'}.`, buildPowerCommand(12, next));
          }}
        >
          12V: {pwr12 ? 'ON' : 'OFF'}
        </button>
        <button
          type="button"
          className={`dlg-btn cam-btn--sec${pwr24 ? ' cam-btn--attn' : ''}`}
          data-testid="cam-v4-pwr-24-btn"
          disabled={!props.motionOk}
          onClick={() => {
            if (pwr24) setConfirm24Off(true);
            else {
              setPwr24(true);
              props.onDirect('24V on.', buildPowerCommand(24, true));
            }
          }}
        >
          24V: {pwr24 ? 'ON' : 'OFF'}
        </button>
        <button
          type="button"
          className="dlg-btn cam-btn--sec"
          data-testid="cam-v4-sleep-btn"
          disabled={!props.motionOk}
          onClick={() => {
            props.onDirect('Sent sleep.', buildSleepCommand());
          }}
        >
          Sleep
        </button>
      </div>
      {confirm24Off ? (
        <Confirm24OffBox
          motionOk={props.motionOk}
          onConfirm={() => {
            setConfirm24Off(false);
            setPwr24(false);
            props.onDirect('24V off.', buildPowerCommand(24, false));
          }}
          onCancel={() => {
            setConfirm24Off(false);
          }}
        />
      ) : null}
    </div>
  );
}

function LaserSafetyChecks(props: {
  readonly checks: CarveraLaserGoggleChecklist;
  readonly onChange: (next: CarveraLaserGoggleChecklist) => void;
}): ReactElement {
  return (
    <div className="cam-laser-safety">
      <label className="cam-laser-safety-row">
        <input
          type="checkbox"
          data-testid="cam-v4-laser-chk-goggles"
          checked={props.checks.gogglesWorn}
          onChange={(e) => {
            props.onChange({ ...props.checks, gogglesWorn: e.target.checked });
          }}
        />
        Rated laser safety goggles worn
      </label>
      <label className="cam-laser-safety-row">
        <input
          type="checkbox"
          data-testid="cam-v4-laser-chk-cover"
          checked={props.checks.enclosureClear}
          onChange={(e) => {
            props.onChange({ ...props.checks, enclosureClear: e.target.checked });
          }}
        />
        Cover closed / beam area clear
      </label>
      <label className="cam-laser-safety-row">
        <input
          type="checkbox"
          data-testid="cam-v4-laser-chk-stop"
          checked={props.checks.stopUnderstood}
          onChange={(e) => {
            props.onChange({ ...props.checks, stopUnderstood: e.target.checked });
          }}
        />
        Direct M321/M323 bypasses CAM checks
      </label>
    </div>
  );
}

function LaserSafetyBox(props: {
  readonly motionOk: boolean;
  readonly canSafeStop: boolean;
  readonly onDirect: (label: string, cmd: string, allowWhileHold?: boolean) => void;
}): ReactElement {
  const [checks, setChecks] = useState(emptyLaserGoggleChecklist);
  const enableOk = props.motionOk && isLaserGoggleChecklistComplete(checks);

  return (
    <div className="cam-laser-box">
      <strong>
        Laser (M321-M325 · Offset Z{String(CARVERA_AIR_LASER_OFFSET_MM.z)} · Test{' '}
        {String(CARVERA_LASER_TEST_POWER * 100)}%)
      </strong>
      <LaserSafetyChecks checks={checks} onChange={setChecks} />
      <div className="cam-estop-row" style={{ marginTop: 6 }}>
        <button
          type="button"
          className="dlg-btn dlg-btn--ok"
          data-testid="cam-v4-laser-m321-btn"
          disabled={!enableOk}
          onClick={() => {
            props.onDirect('Laser enabled (M321).', buildLaserCommand('enable'));
          }}
        >
          M321 On
        </button>
        <button
          type="button"
          className="dlg-btn cam-laser-stop-btn"
          data-testid="cam-v4-laser-m322-btn"
          disabled={!props.canSafeStop}
          onClick={() => {
            props.onDirect('Laser off (M322).', buildLaserCommand('disable'), true);
          }}
        >
          M322 Off
        </button>
        <button
          type="button"
          className="dlg-btn cam-btn--sec"
          data-testid="cam-v4-laser-m323-btn"
          disabled={!enableOk}
          onClick={() => {
            props.onDirect('Laser 1% test (M323).', buildLaserCommand('test-on'));
          }}
        >
          M323 1%
        </button>
      </div>
    </div>
  );
}

/** Phase 2 Probing (M460-M469), Auxiliary Switches (M801-M862), Power & Laser tab. */
export function CamCarveraLiveHwTab(props: {
  readonly motionOk: boolean;
  readonly canSafeStop: boolean;
  readonly onDirect: (label: string, cmd: string, allowWhileHold?: boolean) => void;
}): ReactElement {
  return (
    <div data-testid="cam-v4-probe-tab">
      <ProbingBox motionOk={props.motionOk} onDirect={props.onDirect} />
      <SwitchesBox motionOk={props.motionOk} onDirect={props.onDirect} />
      <PowerRailsBox motionOk={props.motionOk} onDirect={props.onDirect} />
      <LaserSafetyBox
        motionOk={props.motionOk}
        canSafeStop={props.canSafeStop}
        onDirect={props.onDirect}
      />
    </div>
  );
}
