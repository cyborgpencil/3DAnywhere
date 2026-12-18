import { useRef, useState, type ReactElement } from 'react';
import { handleDialogContainerKeyDown, useDialogAutoFocus } from '@3da/ui';
import { CarveraJogSpindleTab, CarveraProbeSettingsTab } from './CamCarveraControlTabs';
import {
  DEFAULT_CONNECT_FORM,
  LiveConnectTab,
  type CarveraConnectForm,
} from './CamCarveraLiveConnect';
import {
  LiveDiagnoseTab,
  LiveDro,
  LiveEmergencyRow,
  LiveStatusPill,
  LiveTabBar,
  type CarveraLiveTab,
} from './CamCarveraLiveParts';
import type { CarveraLink, CarveraLinkSnapshot } from './carveraLink';
import { canExecuteMachineMotion } from './carveraProtocol';
import { isCarveraControlAllowed } from './carveraTransport';
import { useCarveraLink } from './useCarveraLink';
import './camMode.css';

function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : 'The command failed.';
}

function LiveTabContent(props: {
  readonly tab: CarveraLiveTab;
  readonly motionOk: boolean;
  readonly hasNc: boolean;
  readonly live: ReturnType<typeof useCarveraLink>;
  readonly form: CarveraConnectForm;
  readonly onForm: (patch: Partial<CarveraConnectForm>) => void;
  readonly onFeedback: (msg: string) => void;
  readonly onDownloadNc: () => void;
  readonly run: (label: string, fn: (l: CarveraLink) => Promise<unknown>) => void;
}): ReactElement {
  const { live, tab } = props;
  const snap = live.snapshot;
  if (tab === 'connect') {
    return (
      <LiveConnectTab
        snap={snap}
        nowMs={live.nowMs}
        portLabel={live.portLabel}
        notice={live.notice}
        form={props.form}
        hasNc={props.hasNc}
        onForm={props.onForm}
        onConnect={() => {
          void live.connect(props.form);
        }}
        onDisconnect={() => {
          void live.disconnect();
        }}
        onChoosePort={() => {
          void live.choosePort();
        }}
        onDownloadNc={props.onDownloadNc}
      />
    );
  }
  if (tab === 'diagnose') {
    return (
      <LiveDiagnoseTab
        snap={snap}
        connected={snap.state === 'connected'}
        onRunDiagnose={() => {
          props.run('Diagnose finished.', (l) => l.runDiagnose());
        }}
        onRunM119={() => {
          props.run('M119 finished.', (l) => l.runM119());
        }}
        onCopy={() => {
          const text = (snap.diagnose?.raw ?? []).join('\n');
          navigator.clipboard.writeText(text).then(
            () => {
              props.onFeedback('Report copied.');
            },
            () => {
              props.onFeedback('Could not copy the report.');
            },
          );
        }}
      />
    );
  }
  if (tab === 'jog') {
    return <CarveraJogSpindleTab controlsEnabled={props.motionOk} onSend={props.onFeedback} />;
  }
  return <CarveraProbeSettingsTab controlsEnabled={props.motionOk} onSend={props.onFeedback} />;
}

function LiveHeader(props: { readonly snap: CarveraLinkSnapshot }): ReactElement {
  const { snap } = props;
  const shown = snap.state === 'connected' || snap.state === 'lost' ? snap.status : null;
  return (
    <>
      <div className="dlg-hdr">
        <span className="dlg-hdr__dot" />
        Carvera Air Controller (v4)
      </div>
      <LiveStatusPill snap={snap} />
      <div className={snap.state === 'lost' ? 'cam-dro--stale' : undefined}>
        <LiveDro status={shown} />
      </div>
      {snap.state === 'connected' && snap.status?.halted ? (
        <div className="cam-warn-bar" data-testid="cam-v4-alarm-banner">
          ALARM: halted. Motion and Play are off until Unlock.
        </div>
      ) : null}
    </>
  );
}

function LiveFooter(props: {
  readonly directAllowed: boolean;
  readonly feedback: string | null;
  readonly onClose: () => void;
}): ReactElement {
  return (
    <>
      {!props.directAllowed ? (
        <div className="cam-warn-bar" data-testid="cam-v4-direct-gated-note">
          Read-only: connect, status ?, diagnose and M119 run now. Motion, Upload and Play stay off
          (<code>camDirectSend=false</code>).
        </div>
      ) : null}
      {props.feedback ? (
        <div className="cam-summary" data-testid="cam-v4-feedback">
          {props.feedback}
        </div>
      ) : null}
      <div className="dlg-btns" style={{ marginTop: 8 }}>
        <button
          type="button"
          className="dlg-btn dlg-btn--no"
          data-testid="cam-v4-close"
          onClick={props.onClose}
        >
          Close
        </button>
      </div>
    </>
  );
}

/** CAM v4 Carvera Air controller with a real or mock link (`carveraLink`); read-only until `camDirectSend`. */
export function CamCarveraLivePanel(props: {
  readonly hasNc: boolean;
  readonly onDownloadNc: () => void;
  readonly onClose: () => void;
}): ReactElement {
  const cardRef = useRef<HTMLDivElement>(null);
  const [tab, setTab] = useState<CarveraLiveTab>('connect');
  const [form, setForm] = useState<CarveraConnectForm>(DEFAULT_CONNECT_FORM);
  const [feedback, setFeedback] = useState<string | null>(null);
  const live = useCarveraLink();
  useDialogAutoFocus(cardRef);

  const snap = live.snapshot;
  const connected = snap.state === 'connected';
  const directAllowed = isCarveraControlAllowed();
  const motionOk =
    connected &&
    snap.status !== null &&
    canExecuteMachineMotion({
      directSendAllowed: directAllowed,
      presenceConfirmed: false,
      status: snap.status,
    }).ok;

  const run = (label: string, fn: (l: CarveraLink) => Promise<unknown>): void => {
    const link = live.link();
    if (!link) return;
    fn(link).then(
      () => {
        setFeedback(label);
      },
      (err: unknown) => {
        setFeedback(messageOf(err));
      },
    );
  };

  return (
    <div
      ref={cardRef}
      tabIndex={-1}
      role="dialog"
      aria-label="Carvera Air Controller"
      className="dlg-card cam-card cam-card--v1 cam-card--link"
      data-testid="cam-v4-controller-panel"
      data-link-state={snap.state}
      onKeyDown={(e) => {
        handleDialogContainerKeyDown(e, false, props.onClose);
      }}
    >
      <LiveHeader snap={snap} />
      <LiveEmergencyRow
        enabled={connected}
        alarm={snap.status?.halted === true}
        onHold={() => {
          run('Feed Hold (!) sent.', (l) => l.holdFeed());
        }}
        onStop={() => {
          run('Reset / STOP (Ctrl-X) sent.', (l) => l.emergencyStop());
        }}
        onUnlock={() => {
          run('Unlock ($X) sent.', (l) => l.unlock());
        }}
      />
      <LiveTabBar tab={tab} onChange={setTab} />
      <LiveTabContent
        tab={tab}
        motionOk={motionOk}
        hasNc={props.hasNc}
        live={live}
        form={form}
        onForm={(patch) => {
          setForm((f) => ({ ...f, ...patch }));
        }}
        onFeedback={setFeedback}
        onDownloadNc={props.onDownloadNc}
        run={run}
      />
      <LiveFooter directAllowed={directAllowed} feedback={feedback} onClose={props.onClose} />
    </div>
  );
}
