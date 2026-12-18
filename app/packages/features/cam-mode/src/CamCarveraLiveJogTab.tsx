import { useState, type ReactElement } from 'react';
import {
  CARVERA_JOG_STEPS_MM,
  buildG53MoveCommand,
  buildManualToolChangeCommand,
  buildStepperCommand,
  buildToolLengthProbeCommand,
  type CarveraAxis,
} from './carveraMotion';
import {
  CARVERA_AIR_MAX_RPM,
  buildJogCommand,
  buildSetZeroCommand,
  buildSpindleCommand,
} from './carveraProtocol';
import './camMode.css';

type JogMode = 'step' | 'continuous';

type JogPadCell =
  | { readonly kind: 'cmd'; readonly label: string; readonly testId: string; readonly cmd: string }
  | {
      readonly kind: 'axis';
      readonly label: string;
      readonly testId: string;
      readonly axis: CarveraAxis;
      readonly dir: 1 | -1;
    };

const JOG_CELLS: readonly JogPadCell[] = [
  { kind: 'cmd', label: 'Home $H', testId: 'cam-v4-home-btn', cmd: '$H' },
  { kind: 'axis', label: 'Y+', testId: 'cam-v4-jog-y-plus', axis: 'Y', dir: 1 },
  { kind: 'axis', label: 'Z+', testId: 'cam-v4-jog-z-plus', axis: 'Z', dir: 1 },
  { kind: 'axis', label: 'A+', testId: 'cam-v4-jog-a-plus', axis: 'A', dir: 1 },
  { kind: 'axis', label: 'X-', testId: 'cam-v4-jog-x-minus', axis: 'X', dir: -1 },
  { kind: 'axis', label: 'Y-', testId: 'cam-v4-jog-y-minus', axis: 'Y', dir: -1 },
  { kind: 'axis', label: 'X+', testId: 'cam-v4-jog-x-plus', axis: 'X', dir: 1 },
  { kind: 'axis', label: 'A-', testId: 'cam-v4-jog-a-minus', axis: 'A', dir: -1 },
  { kind: 'cmd', label: 'Zero XY', testId: 'cam-v4-zero-xy-btn', cmd: buildSetZeroCommand('XY') },
  { kind: 'cmd', label: 'Zero Z', testId: 'cam-v4-zero-z-btn', cmd: buildSetZeroCommand('Z') },
  { kind: 'axis', label: 'Z-', testId: 'cam-v4-jog-z-minus', axis: 'Z', dir: -1 },
  { kind: 'cmd', label: 'Zero A', testId: 'cam-v4-zero-a-btn', cmd: buildSetZeroCommand('A') },
];

function JogControlsHeader(props: {
  readonly mode: JogMode;
  readonly stepMm: number;
  readonly feed: number;
  readonly onMode: (m: JogMode) => void;
  readonly onStep: (s: number) => void;
  readonly onFeed: (f: number) => void;
}): ReactElement {
  return (
    <>
      <div className="cam-seg">
        <button
          type="button"
          className={`cam-seg__btn${props.mode === 'step' ? ' cam-seg__btn--on' : ''}`}
          data-testid="cam-v4-jog-mode-step"
          onClick={() => {
            props.onMode('step');
          }}
        >
          Step
        </button>
        <button
          type="button"
          className={`cam-seg__btn${props.mode === 'continuous' ? ' cam-seg__btn--on' : ''}`}
          data-testid="cam-v4-jog-mode-cont"
          onClick={() => {
            props.onMode('continuous');
          }}
        >
          Continuous (&lt;400ms)
        </button>
      </div>
      <div className="dlg-row">
        <div className="cam-seg" style={{ marginBottom: 0 }}>
          {CARVERA_JOG_STEPS_MM.map((s) => (
            <button
              key={s}
              type="button"
              className={`cam-seg__btn${props.stepMm === s ? ' cam-seg__btn--on' : ''}`}
              data-testid={`cam-v4-jog-step-${String(s)}`}
              disabled={props.mode === 'continuous'}
              onClick={() => {
                props.onStep(s);
              }}
            >
              {String(s)}
            </button>
          ))}
        </div>
        <input
          type="number"
          min={10}
          max={3000}
          step={50}
          aria-label="Jog feedrate"
          className="cam-inp cam-inp--xs"
          data-testid="cam-v4-jog-feed"
          value={props.feed}
          onChange={(e) => {
            const v = Number(e.target.value);
            if (Number.isFinite(v)) props.onFeed(Math.max(10, Math.min(3000, Math.round(v))));
          }}
        />
      </div>
    </>
  );
}

function JogModeAndPad(props: {
  readonly motionOk: boolean;
  readonly onDirect: (label: string, cmd: string) => void;
  readonly onStartCont: (axis: CarveraAxis, dir: 1 | -1, feed: number) => void;
  readonly onStopCont: () => void;
}): ReactElement {
  const [mode, setMode] = useState<JogMode>('step');
  const [stepMm, setStepMm] = useState<number>(1);
  const [feed, setFeed] = useState<number>(600);

  return (
    <div className="cam-laser-box">
      <JogControlsHeader
        mode={mode}
        stepMm={stepMm}
        feed={feed}
        onMode={setMode}
        onStep={setStepMm}
        onFeed={setFeed}
      />
      <div className="cam-jog-grid">
        {JOG_CELLS.map((c) =>
          c.kind === 'cmd' ? (
            <button
              key={c.testId}
              type="button"
              className="dlg-btn cam-btn--sec cam-btn--mini"
              data-testid={c.testId}
              disabled={!props.motionOk}
              onClick={() => {
                props.onDirect(`Sent ${c.cmd}`, c.cmd);
              }}
            >
              {c.label}
            </button>
          ) : (
            <button
              key={c.testId}
              type="button"
              className="dlg-btn cam-btn--sec cam-btn--mini"
              data-testid={c.testId}
              disabled={!props.motionOk}
              onClick={() => {
                if (mode === 'step') {
                  props.onDirect(`Jog ${c.axis}`, buildJogCommand(c.axis, c.dir * stepMm, feed));
                }
              }}
              onPointerDown={() => {
                if (mode === 'continuous' && props.motionOk) props.onStartCont(c.axis, c.dir, feed);
              }}
              onPointerUp={() => {
                if (mode === 'continuous') props.onStopCont();
              }}
              onPointerCancel={() => {
                if (mode === 'continuous') props.onStopCont();
              }}
              onPointerLeave={() => {
                if (mode === 'continuous') props.onStopCont();
              }}
            >
              {c.label}
            </button>
          ),
        )}
      </div>
    </div>
  );
}

function parseOptCoord(raw: string): number | undefined {
  if (raw.trim() === '') return undefined;
  const n = Number(raw);
  return Number.isFinite(n) ? n : undefined;
}

function G53CoordInputs(props: {
  readonly x: string;
  readonly y: string;
  readonly z: string;
  readonly onX: (v: string) => void;
  readonly onY: (v: string) => void;
  readonly onZ: (v: string) => void;
}): ReactElement {
  return (
    <div className="cam-fixed-grid" style={{ marginTop: 6 }}>
      <input
        type="number"
        aria-label="G53 X"
        className="cam-inp cam-inp--sm"
        data-testid="cam-v4-g53-x"
        value={props.x}
        onChange={(e) => {
          props.onX(e.target.value);
        }}
      />
      <input
        type="number"
        aria-label="G53 Y"
        className="cam-inp cam-inp--sm"
        data-testid="cam-v4-g53-y"
        value={props.y}
        onChange={(e) => {
          props.onY(e.target.value);
        }}
      />
      <input
        type="number"
        aria-label="G53 Z"
        className="cam-inp cam-inp--sm"
        data-testid="cam-v4-g53-z"
        value={props.z}
        onChange={(e) => {
          props.onZ(e.target.value);
        }}
      />
    </div>
  );
}

function G53AndSteppersBox(props: {
  readonly motionOk: boolean;
  readonly onDirect: (label: string, cmd: string) => void;
}): ReactElement {
  const [x, setX] = useState('0');
  const [y, setY] = useState('0');
  const [z, setZ] = useState('0');

  return (
    <div className="cam-laser-box">
      <strong>G53 Machine Move &amp; Steppers</strong>
      <div className="cam-warn-bar" style={{ marginTop: 4 }}>
        G53 moves in raw machine coordinates and bypasses WCS offsets.
      </div>
      <G53CoordInputs x={x} y={y} z={z} onX={setX} onY={setY} onZ={setZ} />
      <div className="cam-estop-row">
        <button
          type="button"
          className="dlg-btn cam-btn--sec"
          data-testid="cam-v4-g53-go-btn"
          disabled={!props.motionOk}
          onClick={() => {
            const cmd = buildG53MoveCommand({
              x: parseOptCoord(x),
              y: parseOptCoord(y),
              z: parseOptCoord(z),
            });
            props.onDirect(`Sent ${cmd}`, cmd);
          }}
        >
          Go G53
        </button>
        <button
          type="button"
          className="dlg-btn cam-btn--sec"
          data-testid="cam-v4-m17-btn"
          disabled={!props.motionOk}
          onClick={() => {
            props.onDirect('Steppers enabled (M17).', buildStepperCommand('enable'));
          }}
        >
          M17 Enable
        </button>
        <button
          type="button"
          className="dlg-btn cam-btn--sec"
          data-testid="cam-v4-m18-btn"
          disabled={!props.motionOk}
          onClick={() => {
            props.onDirect('Steppers released (M18).', buildStepperCommand('disable'));
          }}
        >
          M18 Release
        </button>
      </div>
    </div>
  );
}

function SpindleConfirmDialog(props: {
  readonly rpm: number;
  readonly motionOk: boolean;
  readonly onConfirm: () => void;
  readonly onCancel: () => void;
}): ReactElement {
  return (
    <div className="cam-confirm-box" data-testid="cam-v4-spindle-confirm-dialog">
      <div>
        Confirm <strong>{buildSpindleCommand(true, props.rpm)}</strong>: direct M3 bypasses CAM
        checks. Verify collet is locked and cover is closed.
      </div>
      <div className="cam-estop-row">
        <button
          type="button"
          className="dlg-btn dlg-btn--ok"
          data-testid="cam-v4-spindle-confirm-btn"
          disabled={!props.motionOk}
          onClick={props.onConfirm}
        >
          Confirm M3
        </button>
        <button
          type="button"
          className="dlg-btn cam-btn--sec"
          data-testid="cam-v4-spindle-cancel-btn"
          onClick={props.onCancel}
        >
          Cancel
        </button>
      </div>
    </div>
  );
}

function SpindleControlBox(props: {
  readonly motionOk: boolean;
  readonly canSafeStop: boolean;
  readonly onDirect: (label: string, cmd: string, allowWhileHold?: boolean) => void;
}): ReactElement {
  const [rpm, setRpm] = useState(12000);
  const [confirmM3, setConfirmM3] = useState(false);

  return (
    <div className="cam-laser-box">
      <strong>Spindle (Max {CARVERA_AIR_MAX_RPM} RPM · No ATC)</strong>
      <div className="dlg-row">
        <span className="dlg-row__label">RPM</span>
        <input
          type="number"
          min={0}
          max={CARVERA_AIR_MAX_RPM}
          step={500}
          className="cam-inp cam-inp--xs"
          data-testid="cam-v4-spindle-rpm"
          value={rpm}
          onChange={(e) => {
            const v = Number(e.target.value);
            if (Number.isFinite(v)) setRpm(Math.max(0, Math.min(CARVERA_AIR_MAX_RPM, v)));
          }}
        />
        <button
          type="button"
          className="dlg-btn cam-btn--sec cam-btn--mini"
          data-testid="cam-v4-spindle-start-btn"
          disabled={!props.motionOk}
          onClick={() => {
            setConfirmM3(true);
          }}
        >
          M3 Spin...
        </button>
        <button
          type="button"
          className="dlg-btn cam-laser-stop-btn cam-btn--mini"
          data-testid="cam-v4-spindle-stop-btn"
          disabled={!props.canSafeStop}
          onClick={() => {
            setConfirmM3(false);
            props.onDirect('Spindle stopped (M5).', buildSpindleCommand(false, 0), true);
          }}
        >
          M5 Stop
        </button>
      </div>
      {confirmM3 ? (
        <SpindleConfirmDialog
          rpm={rpm}
          motionOk={props.motionOk}
          onConfirm={() => {
            setConfirmM3(false);
            const cmd = buildSpindleCommand(true, rpm);
            props.onDirect(`Spindle started (${cmd}).`, cmd);
          }}
          onCancel={() => {
            setConfirmM3(false);
          }}
        />
      ) : null}
    </div>
  );
}

function ManualToolChangeBox(props: {
  readonly motionOk: boolean;
  readonly onDirect: (label: string, cmd: string) => void;
}): ReactElement {
  const [toolNum, setToolNum] = useState(1);
  const [showM490, setShowM490] = useState(false);

  return (
    <div className="cam-laser-box">
      <div className="dlg-row">
        <span className="dlg-row__label">Tool T#</span>
        <input
          type="number"
          min={0}
          max={999999}
          className="cam-inp cam-inp--xs"
          data-testid="cam-v4-tool-num"
          value={toolNum}
          onChange={(e) => {
            const v = Number(e.target.value);
            if (Number.isFinite(v)) setToolNum(Math.max(0, Math.round(v)));
          }}
        />
        <button
          type="button"
          className="dlg-btn cam-btn--sec cam-btn--mini"
          data-testid="cam-v4-m490-btn"
          disabled={!props.motionOk}
          onClick={() => {
            setShowM490((v) => !v);
          }}
        >
          M490.2 Tool Change...
        </button>
      </div>
      {showM490 ? (
        <div className="cam-confirm-box" data-testid="cam-v4-m490-checklist">
          <div>Manual tool change (Carvera Air has no ATC): swap lever collet, then lock.</div>
          <div className="cam-estop-row">
            <button
              type="button"
              className="dlg-btn dlg-btn--ok"
              data-testid="cam-v4-m490-send-btn"
              disabled={!props.motionOk}
              onClick={() => {
                const cmd = buildManualToolChangeCommand(toolNum);
                props.onDirect(`Sent ${cmd}.`, cmd);
              }}
            >
              Send M490.2
            </button>
            <button
              type="button"
              className="dlg-btn cam-btn--sec"
              data-testid="cam-v4-m491-btn"
              disabled={!props.motionOk}
              onClick={() => {
                props.onDirect('Probing tool length (M491).', buildToolLengthProbeCommand());
              }}
            >
              Probe M491
            </button>
            <button
              type="button"
              className="dlg-btn cam-btn--sec"
              onClick={() => {
                setShowM490(false);
              }}
            >
              Close
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** Phase 2 Jog, G53, Steppers, Spindle Confirmation & Manual M490.2 Tool Change tab. */
export function CamCarveraLiveJogTab(props: {
  readonly motionOk: boolean;
  readonly canSafeStop: boolean;
  readonly onDirect: (label: string, cmd: string, allowWhileHold?: boolean) => void;
  readonly onStartCont: (axis: CarveraAxis, dir: 1 | -1, feed: number) => void;
  readonly onStopCont: () => void;
}): ReactElement {
  return (
    <div data-testid="cam-v4-jog-tab">
      <JogModeAndPad
        motionOk={props.motionOk}
        onDirect={props.onDirect}
        onStartCont={props.onStartCont}
        onStopCont={props.onStopCont}
      />
      <G53AndSteppersBox motionOk={props.motionOk} onDirect={props.onDirect} />
      <SpindleControlBox
        motionOk={props.motionOk}
        canSafeStop={props.canSafeStop}
        onDirect={props.onDirect}
      />
      <ManualToolChangeBox motionOk={props.motionOk} onDirect={props.onDirect} />
    </div>
  );
}
