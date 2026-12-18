import { useEffect, useRef, useState, type ReactElement } from 'react';
import { isFeatureEnabled } from '@3da/core';
import { handleDialogContainerKeyDown, useDialogAutoFocus } from '@3da/ui';
import {
  DEFAULT_CONNECT_FORM,
  LiveConnectTab,
  type CarveraConnectForm,
} from './CamCarveraLiveConnect';
import { CamCarveraLiveHwTab } from './CamCarveraLiveHwTab';
import { CamCarveraLiveJogTab } from './CamCarveraLiveJogTab';
import {
  LiveDiagnoseTab,
  LiveDro,
  LiveEmergencyRow,
  LiveStatusPill,
  LiveTabBar,
  type CarveraLiveTab,
} from './CamCarveraLiveParts';
import type { CarveraLink, CarveraLinkSnapshot } from './carveraLink';
import type { CarveraAxis } from './carveraMotion';
import { canExecuteMachineMotion } from './carveraProtocol';
import { isCarveraControlAllowed } from './carveraTransport';
import { useCarveraLink } from './useCarveraLink';
import { useCarveraWifi, type UseCarveraWifi } from './useCarveraWifi';
import './camMode.css';

function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : 'The command failed.';
}

function buildSdHandlers(
  run: (label: string, fn: (l: CarveraLink) => Promise<unknown>) => void,
  live: ReturnType<typeof useCarveraLink>,
) {
  return {
    onListSd: (): void => {
      run('SD files refreshed.', (l) => l.listSdFiles());
    },
    onUploadSd: (remotePath: string, content: string, useQuickLz: boolean): void => {
      run(`Uploaded ${remotePath}.`, async (l) => {
        const res = await l.uploadFile({ remotePath, content, useQuickLz });
        if (!res.ok) throw new Error(res.message);
        await l.listSdFiles();
        return res;
      });
    },
    onCancelUpload: (): void => {
      live.link()?.cancelUpload();
    },
    onDeleteSd: (remotePath: string): void => {
      run(`Deleted ${remotePath}.`, (l) => l.deleteSdFile(remotePath));
    },
    onPlaySd: (remotePath: string, checklist: Parameters<CarveraLink['playSdFile']>[1]): void => {
      run(`Started SD job ${remotePath}.`, (l) => l.playSdFile(remotePath, checklist));
    },
  };
}

type LiveTabProps = {
  readonly tab: CarveraLiveTab;
  readonly motionOk: boolean;
  readonly canSafeStop: boolean;
  readonly directAllowed: boolean;
  readonly wifiBridgeAllowed: boolean;
  readonly hasNc: boolean;
  readonly ncText?: string | null | undefined;
  readonly projectName?: string | undefined;
  readonly live: ReturnType<typeof useCarveraLink>;
  readonly wifi: UseCarveraWifi;
  readonly form: CarveraConnectForm;
  readonly onForm: (patch: Partial<CarveraConnectForm>) => void;
  readonly onFeedback: (msg: string) => void;
  readonly onDownloadNc: () => void;
  readonly run: (label: string, fn: (l: CarveraLink) => Promise<unknown>) => void;
};

function LiveConnectOrDiagnoseTab(props: LiveTabProps): ReactElement {
  const { live, tab, wifi } = props;
  const snap = live.snapshot;
  if (tab === 'connect') {
    const sd = buildSdHandlers(props.run, live);
    return (
      <LiveConnectTab
        snap={snap}
        nowMs={live.nowMs}
        portLabel={live.portLabel}
        notice={live.notice}
        form={props.form}
        hasNc={props.hasNc}
        ncText={props.ncText}
        projectName={props.projectName}
        directAllowed={props.directAllowed}
        wifiBridgeAllowed={props.wifiBridgeAllowed}
        wifi={wifi}
        onForm={props.onForm}
        onConnect={() => {
          void live.connect({
            ...props.form,
            bridgeUrl: wifi.bridgeUrl,
            wifiTarget: wifi.resolvedTarget(),
            onBeacon: wifi.upsertBeacon,
          });
        }}
        onDisconnect={() => {
          void live.disconnect();
        }}
        onSwitchMachine={() => {
          void live.disconnect().then(() => wifi.discover(props.form.useMock));
        }}
        onChoosePort={() => {
          void live.choosePort();
        }}
        onDownloadNc={props.onDownloadNc}
        {...sd}
      />
    );
  }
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

function LiveTabContent(props: LiveTabProps): ReactElement {
  if (props.tab === 'connect' || props.tab === 'diagnose') {
    return <LiveConnectOrDiagnoseTab {...props} />;
  }
  const sendDirect = (label: string, cmd: string, allowWhileHold = false): void => {
    props.run(label, (l) => l.sendDirectCommand(cmd, { allowWhileHold }));
  };
  const startCont = (axis: CarveraAxis, dir: 1 | -1, feed: number): void => {
    props.run(`Jogging ${axis}${dir > 0 ? '+' : '-'}...`, (l) =>
      l.startContinuousJog(axis, dir, feed),
    );
  };
  const stopCont = (): void => {
    const link = props.live.link();
    if (link) void link.stopContinuousJog();
  };
  if (props.tab === 'jog') {
    return (
      <CamCarveraLiveJogTab
        motionOk={props.motionOk}
        canSafeStop={props.canSafeStop}
        onDirect={sendDirect}
        onStartCont={startCont}
        onStopCont={stopCont}
      />
    );
  }
  return (
    <CamCarveraLiveHwTab
      motionOk={props.motionOk}
      canSafeStop={props.canSafeStop}
      onDirect={sendDirect}
    />
  );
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

function useStopJogOnBlurOrEscape(getLink: () => CarveraLink | null, active: boolean): void {
  const getLinkRef = useRef(getLink);
  getLinkRef.current = getLink;

  useEffect(() => {
    if (!active) return;
    const stop = (): void => {
      void getLinkRef.current()?.stopContinuousJog();
    };
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') stop();
    };
    window.addEventListener('blur', stop);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('blur', stop);
      window.removeEventListener('keydown', onKey);
      stop();
    };
  }, [active]);
}

function buildEmergencyCallbacks(
  run: (label: string, fn: (l: CarveraLink) => Promise<unknown>) => void,
) {
  return {
    onHold: (): void => {
      run('Feed Hold (!) sent.', (l) => l.holdFeed());
    },
    onResume: (): void => {
      run('Cycle Resume (~) sent.', (l) => l.resumeCycle());
    },
    onCancel: (): void => {
      run('Action Cancelled (Ctrl-Y).', (l) => l.cancelAction());
    },
    onStop: (): void => {
      run('Reset / STOP (Ctrl-X) sent.', (l) => l.emergencyStop());
    },
    onUnlock: (): void => {
      run('Unlock ($X) sent.', (l) => l.unlock());
    },
  };
}

function computePanelGates(snap: CarveraLinkSnapshot) {
  const connected = snap.state === 'connected';
  const directAllowed = isCarveraControlAllowed();
  const canSafeStop = connected && directAllowed && snap.status !== null && !snap.status.halted;
  const motionOk =
    connected &&
    snap.status !== null &&
    canExecuteMachineMotion({
      directSendAllowed: directAllowed,
      presenceConfirmed: false,
      status: snap.status,
    }).ok;
  return {
    connected,
    directAllowed,
    wifiBridgeAllowed: isFeatureEnabled('carveraWifiBridge'),
    canSafeStop,
    motionOk,
  };
}

/** CAM v4 Carvera Air controller with a real or mock link (`carveraLink`); motion gated behind `camDirectSend`. */
export function CamCarveraLivePanel(props: {
  readonly hasNc: boolean;
  readonly ncText?: string | null | undefined;
  readonly projectName?: string | undefined;
  readonly onDownloadNc: () => void;
  readonly onClose: () => void;
}): ReactElement {
  const cardRef = useRef<HTMLDivElement>(null);
  const [tab, setTab] = useState<CarveraLiveTab>('connect');
  const [form, setForm] = useState<CarveraConnectForm>(DEFAULT_CONNECT_FORM);
  const [feedback, setFeedback] = useState<string | null>(null);
  const live = useCarveraLink();
  const wifi = useCarveraWifi();
  useDialogAutoFocus(cardRef);

  const snap = live.snapshot;
  const gates = computePanelGates(snap);
  useStopJogOnBlurOrEscape(live.link, snap.continuousJogActive);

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
  const emergency = buildEmergencyCallbacks(run);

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
        enabled={gates.connected}
        alarm={snap.status?.halted === true}
        {...emergency}
      />
      <LiveTabBar tab={tab} onChange={setTab} />
      <LiveTabContent
        tab={tab}
        {...gates}
        hasNc={props.hasNc}
        ncText={props.ncText}
        projectName={props.projectName}
        live={live}
        wifi={wifi}
        form={form}
        onForm={(patch) => {
          setForm((f) => ({ ...f, ...patch }));
        }}
        onFeedback={setFeedback}
        onDownloadNc={props.onDownloadNc}
        run={run}
      />
      <LiveFooter directAllowed={gates.directAllowed} feedback={feedback} onClose={props.onClose} />
    </div>
  );
}
