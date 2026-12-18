import type { ReactElement } from 'react';
import type { CarveraLinkSnapshot } from './carveraLink';
import {
  CARVERA_WIFI_IDLE_TIMEOUT_MS,
  type CarveraDiscoveredMachine,
} from './carveraWifiDiscovery';
import type { UseCarveraWifi } from './useCarveraWifi';
import './camMode.css';

function ageSecLabel(nowMs: number, ts: number | null): string {
  if (ts === null) return 'waiting';
  return `${(Math.max(0, nowMs - ts) / 1000).toFixed(1)}s`;
}

function WifiMachineRow(props: {
  readonly machine: CarveraDiscoveredMachine;
  readonly selected: boolean;
  readonly locked: boolean;
  readonly nowMs: number;
  readonly onSelect: (id: string) => void;
}): ReactElement {
  const { machine } = props;
  const age = ageSecLabel(props.nowMs, machine.lastSeenAt);
  const title = machine.busy
    ? 'Unavailable: another controller holds TCP 2222 (busy=1).'
    : `Select ${machine.name} (${machine.host}:${String(machine.tcpPort)})`;
  return (
    <button
      type="button"
      title={title}
      data-testid={`cam-v4-wifi-machine-${machine.name}`}
      className={`dlg-btn cam-wifi-row${props.selected ? ' cam-wifi-row--sel' : ''}`}
      disabled={props.locked || machine.busy}
      onClick={() => {
        props.onSelect(machine.id);
      }}
    >
      <span className="cam-wifi-row__meta">
        <strong>{machine.name}</strong>
        <span>
          {machine.host}:{String(machine.tcpPort)} · {age}
        </span>
      </span>
      <span
        data-testid={`cam-v4-wifi-badge-${machine.name}`}
        className={`cam-wifi-badge ${machine.busy ? 'cam-wifi-badge--busy' : 'cam-wifi-badge--idle'}`}
      >
        {machine.busy ? 'Busy (1 client)' : 'Idle'}
      </span>
    </button>
  );
}

function WifiConnectedCard(props: {
  readonly snap: CarveraLinkSnapshot;
  readonly nowMs: number;
  readonly manualEndpoint: string;
  readonly onSwitchMachine: () => void;
}): ReactElement {
  const replyAge = ageSecLabel(props.nowMs, props.snap.lastReplyAt);
  const limitSec = ((props.snap.keepaliveLimitMs ?? CARVERA_WIFI_IDLE_TIMEOUT_MS) / 1000).toFixed(
    1,
  );
  return (
    <div className="cam-laser-box" data-testid="cam-v4-wifi-connected-box">
      <strong>Wi-Fi TCP 2222 Link</strong>
      <div className="cam-summary">
        Target: {props.snap.wifiTarget ?? props.manualEndpoint} · Upload chunks: 8192 B
      </div>
      <div className="cam-summary" data-testid="cam-v4-wifi-keepalive">
        Keepalive: {replyAge} / {limitSec}s idle limit · Busy lock held by this session
      </div>
      <button
        type="button"
        className="dlg-btn cam-btn--sec"
        data-testid="cam-v4-wifi-switch-btn"
        onClick={props.onSwitchMachine}
      >
        Switch Machine (release busy lock)
      </button>
    </div>
  );
}

function WifiEndpointFields(props: {
  readonly wifi: UseCarveraWifi;
  readonly live: boolean;
  readonly useMock: boolean;
}): ReactElement {
  const { wifi } = props;
  return (
    <>
      <label className="dlg-row">
        <span className="dlg-row__label">Bridge WS URL</span>
        <input
          type="text"
          className="cam-inp"
          data-testid="cam-v4-wifi-ws-url"
          aria-label="Bridge WS URL"
          value={wifi.bridgeUrl}
          disabled={props.live}
          onChange={(e) => {
            wifi.setBridgeUrl(e.target.value);
          }}
        />
      </label>
      <label className="dlg-row">
        <span className="dlg-row__label">Manual host:port</span>
        <input
          type="text"
          className="cam-inp"
          data-testid="cam-v4-wifi-manual-endpoint"
          aria-label="Manual host:port"
          value={wifi.manualEndpoint}
          disabled={props.live}
          onChange={(e) => {
            wifi.setManualEndpoint(e.target.value);
          }}
        />
      </label>
      <div className="cam-estop-row">
        <button
          type="button"
          className="dlg-btn cam-btn--sec"
          data-testid="cam-v4-wifi-health-btn"
          disabled={props.live || wifi.scanning}
          onClick={() => {
            void wifi.testBridge(props.useMock);
          }}
        >
          Test Bridge
        </button>
        <button
          type="button"
          className="dlg-btn cam-btn--sec"
          data-testid="cam-v4-wifi-discover-btn"
          disabled={props.live || wifi.scanning}
          onClick={() => {
            void wifi.discover(props.useMock);
          }}
        >
          Listen UDP 3333
        </button>
      </div>
    </>
  );
}

function WifiSetupCard(props: {
  readonly nowMs: number;
  readonly live: boolean;
  readonly useMock: boolean;
  readonly wifi: UseCarveraWifi;
}): ReactElement {
  const { wifi } = props;
  return (
    <div className="cam-laser-box cam-wifi-card" data-testid="cam-v4-wifi-panel">
      <strong>Wi-Fi Bridge &amp; Discovery (UDP 3333)</strong>
      <WifiEndpointFields wifi={wifi} live={props.live} useMock={props.useMock} />
      {wifi.bridgeStatus ? (
        <div className="cam-summary" data-testid="cam-v4-wifi-status-msg">
          {wifi.bridgeStatus}
        </div>
      ) : null}
      <div className="cam-wifi-picker" data-testid="cam-v4-wifi-picker">
        {wifi.machines.length === 0 ? (
          <div className="cam-summary">
            No UDP 3333 beacons yet. Click Listen UDP 3333 or enter manual host:2222.
          </div>
        ) : (
          wifi.machines.map((m) => (
            <WifiMachineRow
              key={m.id}
              machine={m}
              selected={wifi.selectedMachineId === m.id}
              locked={props.live}
              nowMs={props.nowMs}
              onSelect={wifi.selectMachine}
            />
          ))
        )}
      </div>
      <details className="cam-wifi-notes" data-testid="cam-v4-wifi-setup-notes">
        <summary>Bridge setup notes (local LAN only)</summary>
        <div className="cam-summary">
          Run a local WebSocket relay forwarding binary TCP port 2222 (<code>TCP_NODELAY</code>) and
          UDP port 3333 beacons (<code>name,host,tcp_port,busy</code>). Keepalive polls every{' '}
          <code>&lt;= 2 s</code> to stay within the firmware 10 s idle timeout.
        </div>
      </details>
    </div>
  );
}

/** Phase 4 Wi-Fi bridge setup, UDP 3333 discovery picker, and 10 s keepalive readout. */
export function CamCarveraWifiSection(props: {
  readonly snap: CarveraLinkSnapshot;
  readonly nowMs: number;
  readonly useMock: boolean;
  readonly bridgeAllowed: boolean;
  readonly wifi: UseCarveraWifi;
  readonly onSwitchMachine: () => void;
}): ReactElement {
  if (!props.bridgeAllowed) {
    return (
      <div className="cam-warn-bar" data-testid="cam-v4-wifi-gated-note">
        Wi-Fi LAN Bridge &amp; UDP 3333 discovery stay OFF by default (
        <code>carveraWifiBridge=false</code>). Enable <code>?flag-carveraWifiBridge=1</code> or use
        USB Serial / Mock.
      </div>
    );
  }
  if (props.snap.state === 'connected' && props.snap.transportKind === 'ws-bridge') {
    return (
      <WifiConnectedCard
        snap={props.snap}
        nowMs={props.nowMs}
        manualEndpoint={props.wifi.manualEndpoint}
        onSwitchMachine={props.onSwitchMachine}
      />
    );
  }
  return (
    <WifiSetupCard
      nowMs={props.nowMs}
      live={props.snap.state === 'connected' || props.snap.state === 'connecting'}
      useMock={props.useMock}
      wifi={props.wifi}
    />
  );
}
