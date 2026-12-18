import type { ReactElement } from 'react';
import { describeCarveraHaltReasons, type CarveraDiagnoseReport } from './carveraDiagnose';
import type { CarveraLinkSnapshot } from './carveraLink';
import type { CarveraStatusReport } from './carveraProtocol';
import './camMode.css';

export type CarveraLiveTab = 'connect' | 'diagnose' | 'jog' | 'probe';

const AXES = ['X', 'Y', 'Z', 'A'] as const;

function fmt(n: number | undefined): string {
  return (n ?? 0).toFixed(2);
}

export function linkPillText(snap: CarveraLinkSnapshot): string {
  switch (snap.state) {
    case 'connecting':
      return snap.transportKind === 'ws-bridge'
        ? 'Connecting... Wi-Fi Bridge'
        : 'Connecting... USB Web Serial';
    case 'connected': {
      const parts = ['Connected', snap.wireMode ?? '?', snap.model ?? 'CA1'];
      if (snap.transportKind === 'ws-bridge') parts.push('Wi-Fi 2222');
      if (snap.version) parts.push(`FW ${snap.version}`);
      if (snap.status?.halted) parts.push('ALARM (H:1)');
      return parts.join(' | ');
    }
    case 'lost':
      return 'Connection lost';
    case 'error':
      return 'Could not connect';
    default:
      return 'Disconnected';
  }
}

export function LiveStatusPill(props: { readonly snap: CarveraLinkSnapshot }): ReactElement {
  const alarm = props.snap.state === 'connected' && props.snap.status?.halted === true;
  return (
    <div
      className={`cam-link-pill${alarm ? ' cam-link-pill--alarm' : ''}`}
      data-testid="cam-v4-link-pill"
      data-link-state={props.snap.state}
    >
      {linkPillText(props.snap)}
    </div>
  );
}

/** Persistent X/Y/Z/A readout: work position large, machine position small. */
export function LiveDro(props: { readonly status: CarveraStatusReport | null }): ReactElement {
  const s = props.status;
  const info = s
    ? `F ${String(s.feedMmMin)} mm/min  S ${String(s.spindleRpm)} RPM  T${String(s.toolNum)}  ${s.wcs}  Job: ${
        s.progressPct === null ? 'none' : `${String(s.progressPct)}%`
      }`
    : 'No status yet';
  return (
    <div data-testid="cam-v4-status-dro">
      <div className="cam-dro__state">
        <strong>{s ? `${s.state} · ${s.model} · ${s.wcs}` : 'No status yet'}</strong> · WPos large,
        MPos small
      </div>
      <div className="cam-dro">
        {AXES.map((ax, i) => (
          <div
            key={ax}
            className={`cam-dro__cell${s ? '' : ' cam-dro__cell--off'}`}
            data-testid={`cam-v4-dro-${ax.toLowerCase()}`}
          >
            <span className="cam-dro__axis">{ax}</span>
            <span className="cam-dro__w">{s ? fmt(s.wpos[i]) : '- - -'}</span>
            <span className="cam-dro__m">{s ? `M ${fmt(s.mpos[i])}` : 'M - - -'}</span>
          </div>
        ))}
      </div>
      <div className="cam-dro__info" data-testid="cam-v4-dro-info">
        {info}
      </div>
    </div>
  );
}

export function LiveEmergencyRow(props: {
  readonly enabled: boolean;
  readonly alarm: boolean;
  readonly onHold: () => void;
  readonly onResume: () => void;
  readonly onCancel: () => void;
  readonly onStop: () => void;
  readonly onUnlock: () => void;
}): ReactElement {
  return (
    <div className="cam-rt-row" data-testid="cam-v4-rt-row">
      <button
        type="button"
        className="dlg-btn cam-laser-hold-btn"
        data-testid="cam-v4-hold-btn"
        disabled={!props.enabled}
        onClick={props.onHold}
      >
        Hold !
      </button>
      <button
        type="button"
        className="dlg-btn cam-btn--sec"
        data-testid="cam-v4-resume-btn"
        disabled={!props.enabled}
        onClick={props.onResume}
      >
        Resume ~
      </button>
      <button
        type="button"
        className="dlg-btn cam-btn--sec"
        data-testid="cam-v4-cancel-btn"
        disabled={!props.enabled}
        onClick={props.onCancel}
      >
        Cancel ^Y
      </button>
      <button
        type="button"
        className="dlg-btn cam-laser-stop-btn"
        data-testid="cam-v4-stop-btn"
        disabled={!props.enabled}
        onClick={props.onStop}
      >
        STOP ^X
      </button>
      <button
        type="button"
        className={`dlg-btn cam-btn--sec${props.alarm ? ' cam-btn--attn' : ''}`}
        data-testid="cam-v4-unlock-btn"
        disabled={!props.enabled}
        onClick={props.onUnlock}
      >
        Unlock $X
      </button>
    </div>
  );
}

const TABS: ReadonlyArray<{ readonly id: CarveraLiveTab; readonly label: string }> = [
  { id: 'connect', label: 'Connect & Files' },
  { id: 'diagnose', label: 'Diagnose' },
  { id: 'jog', label: 'Jog & Spindle' },
  { id: 'probe', label: 'Probe & HW' },
];

export function LiveTabBar(props: {
  readonly tab: CarveraLiveTab;
  readonly onChange: (t: CarveraLiveTab) => void;
}): ReactElement {
  return (
    <div className="cam-seg" style={{ marginTop: 6 }}>
      {TABS.map((t) => (
        <button
          key={t.id}
          type="button"
          className={`cam-seg__btn${props.tab === t.id ? ' cam-seg__btn--on' : ''}`}
          data-testid={`cam-v4-tab-${t.id}`}
          onClick={() => {
            props.onChange(t.id);
          }}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

function chipText(kind: 'end' | 'cover' | 'probe' | 'estop' | 'button', v: boolean | null): string {
  if (v === null) return '-';
  switch (kind) {
    case 'end':
      return v ? 'HIT' : 'open';
    case 'cover':
      return v ? 'OPEN' : 'closed';
    case 'probe':
      return v ? 'TRIGGERED' : 'open';
    case 'estop':
      return v ? 'PRESSED' : 'released';
    case 'button':
      return v ? 'down' : 'up';
  }
}

function diagnoseChips(r: CarveraDiagnoseReport | null): ReadonlyArray<{
  readonly id: string;
  readonly label: string;
  readonly text: string;
  readonly hit: boolean;
}> {
  const e = r?.endstops;
  const mk = (
    id: string,
    label: string,
    kind: 'end' | 'cover' | 'probe' | 'estop' | 'button',
    v: boolean | null | undefined,
  ): { id: string; label: string; text: string; hit: boolean } => ({
    id,
    label,
    text: chipText(kind, v ?? null),
    hit: v === true && kind !== 'button',
  });
  return [
    mk('x', 'X end', 'end', e?.x),
    mk('y', 'Y end', 'end', e?.y),
    mk('z', 'Z end', 'end', e?.z),
    mk('a', 'A end', 'end', e?.a),
    mk('cover', 'Cover', 'cover', r?.coverOpen),
    mk('probe', 'Z probe', 'probe', r?.probeTriggered),
    mk('estop', 'E-stop', 'estop', r?.estopPressed),
    mk('button', 'Front btn', 'button', r?.frontButtonDown),
  ];
}

export function LiveDiagnoseTab(props: {
  readonly snap: CarveraLinkSnapshot;
  readonly connected: boolean;
  readonly onRunDiagnose: () => void;
  readonly onRunM119: () => void;
  readonly onCopy: () => void;
}): ReactElement {
  const report = props.snap.diagnose;
  const reasons = report ? describeCarveraHaltReasons(report) : [];
  const halted = props.snap.status?.halted === true;
  const temp = (v: number | null | undefined): string =>
    v === null || v === undefined ? '-' : `${String(v)} C`;
  return (
    <div data-testid="cam-v4-diagnose-tab">
      <strong>Switches and inputs (M119 and diagnose)</strong>
      <div className="cam-chip-grid">
        {diagnoseChips(report).map((c) => (
          <div
            key={c.id}
            className={`cam-chip${c.hit ? ' cam-chip--hit' : ''}`}
            data-testid={`cam-v4-chip-${c.id}`}
          >
            <span className="cam-chip__label">{c.label}</span>
            <span className="cam-chip__value">{c.text}</span>
          </div>
        ))}
      </div>
      <div className="cam-summary" data-testid="cam-v4-temps">
        Spindle {temp(report?.spindleTempC)} (halts at 70 C) · PSU {temp(report?.psuTempC)} (halts
        at 60 C)
      </div>
      {halted ? (
        <div className="cam-warn-bar" data-testid="cam-v4-halt-reasons">
          {reasons.length > 0
            ? `Alarm: ${reasons.join(', ')}. Fix the cause, then Unlock ($X).`
            : 'Alarm: halted. Run diagnose to see why, then Unlock ($X).'}
        </div>
      ) : null}
      <div className="cam-estop-row" style={{ marginTop: 6 }}>
        <button
          type="button"
          className="dlg-btn dlg-btn--ok"
          data-testid="cam-v4-run-diagnose-btn"
          disabled={!props.connected}
          onClick={props.onRunDiagnose}
        >
          Run diagnose
        </button>
        <button
          type="button"
          className="dlg-btn cam-btn--sec"
          data-testid="cam-v4-run-m119-btn"
          disabled={!props.connected}
          onClick={props.onRunM119}
        >
          Run M119
        </button>
        <button
          type="button"
          className="dlg-btn cam-btn--sec"
          data-testid="cam-v4-copy-report-btn"
          disabled={!report}
          onClick={props.onCopy}
        >
          Copy report
        </button>
      </div>
      <div className="cam-console" data-testid="cam-v4-console">
        {props.snap.consoleLines.length === 0
          ? 'No replies yet (read-only commands only).'
          : props.snap.consoleLines.slice(-6).join('\n')}
      </div>
    </div>
  );
}
