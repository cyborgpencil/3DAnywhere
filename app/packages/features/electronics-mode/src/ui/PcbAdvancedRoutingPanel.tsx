import { useState, type ReactElement } from 'react';
import type { ElectronicsProjectData, PcbCopperLayer, PcbViaKind } from '@3da/core';
import {
  applyMeanderLengthTune,
  computeDiffPairMetrics,
  quickTuneDiffPair,
  routeDifferentialPair,
  upsertDiffPairRule,
} from '../model/advancedRouting';
import type {
  AutorouterEffort,
  AutorouterOptions,
  AutorouterScope,
} from '../model/autorouterEngine';
import { setPcbLayerCount } from '../model/pcbOps';
import {
  computePanelizationLayout,
  generateViaShielding,
  generateViaStitching,
  placeTypedVia,
  setPanelizationConfig,
} from '../model/viaAndPanelOps';

export type PcbAdvancedRoutingPanelProps = {
  readonly data: ElectronicsProjectData;
  readonly activeLayer: PcbCopperLayer;
  readonly highlightedNetId: string | null;
  readonly autorouterStatus: string | null;
  readonly autorouterRunning: boolean;
  readonly onRunAutorouter: (options: AutorouterOptions) => void;
  readonly onCancelAutorouter: () => void;
  readonly onCommit: (next: ElectronicsProjectData, label: string) => void;
  readonly onToast: (text: string, tone?: 'success' | 'warn') => void;
};

function ensureAndRouteDiffPair(
  data: ElectronicsProjectData,
  layer: PcbCopperLayer,
): ElectronicsProjectData {
  const netA = data.nets[0]?.id ?? 'net-dp';
  const netB = data.nets[1]?.id ?? 'net-dm';
  let next = upsertDiffPairRule(data, {
    id: 'dp-1',
    name: 'DIFF1',
    positiveNetId: netA,
    negativeNetId: netB,
    traceWidthMm: 0.25,
    gapMm: 0.2,
    maxSkewMm: 0.3,
  });
  next = routeDifferentialPair(next, 'dp-1', layer, [
    { xMm: 10, yMm: 20 },
    { xMm: 44, yMm: 20 },
  ]);
  return {
    ...next,
    pcb2d: {
      ...next.pcb2d,
      traces: next.pcb2d.traces.map((t, idx) =>
        idx === next.pcb2d.traces.length - 2 ? { ...t, x2Mm: 47 } : t,
      ),
    },
  };
}

function DiffPairSection(props: {
  readonly data: ElectronicsProjectData;
  readonly activeLayer: PcbCopperLayer;
  readonly onCommit: (next: ElectronicsProjectData, label: string) => void;
  readonly onToast: (text: string, tone?: 'success' | 'warn') => void;
}): ReactElement {
  const { data } = props;
  const firstPair = data.pcb2d.diffPairs?.[0];
  const metrics = firstPair ? computeDiffPairMetrics(data, firstPair) : null;
  return (
    <section className="elec-section">
      <div className="elec-label">Diff Pairs &amp; Meander</div>
      <div className="mfg-summary-box" data-testid="adv-diff-skew">
        {metrics ? (
          <>
            <span>{metrics.name}</span>
            <span>Skew {metrics.skewMm.toFixed(2)} mm</span>
            <span>+ {metrics.posLengthMm.toFixed(1)}</span>
            <span>- {metrics.negLengthMm.toFixed(1)}</span>
          </>
        ) : (
          <span>No pair defined</span>
        )}
      </div>
      <div className="mfg-btn-grid">
        <button
          type="button"
          data-testid="adv-route-diff"
          className="elec-btn elec-btn--sm"
          onClick={() => {
            props.onCommit(
              ensureAndRouteDiffPair(data, props.activeLayer),
              'Route diff pair DIFF1',
            );
            props.onToast('Routed coupled differential pair DIFF1', 'success');
          }}
        >
          Route Pair
        </button>
        <button
          type="button"
          data-testid="adv-quicktune"
          className="elec-btn elec-btn--sm"
          disabled={!firstPair}
          onClick={() => {
            if (!firstPair) return;
            const res = quickTuneDiffPair(data, firstPair.id);
            props.onCommit(res.data, 'QuickTune diff pair skew');
            props.onToast(
              `QuickTune skew: ${res.metrics?.skewMm.toFixed(2) ?? '0.00'} mm`,
              'success',
            );
          }}
        >
          QuickTune
        </button>
      </div>
      <button
        type="button"
        data-testid="adv-meander-tune"
        className="elec-btn elec-btn--sm"
        disabled={!firstPair}
        onClick={() => {
          if (!firstPair) return;
          const m = computeDiffPairMetrics(data, firstPair);
          const res = applyMeanderLengthTune(data, firstPair.negativeNetId, m.negLengthMm + 4);
          props.onCommit(res.data, 'Meander length tune');
          props.onToast(`Meander +${res.addedMm.toFixed(2)} mm`, 'success');
        }}
      >
        Meander +4 mm
      </button>
    </section>
  );
}

function ViaKindButtons(props: {
  readonly viaKind: PcbViaKind;
  readonly onChange: (k: PcbViaKind) => void;
}): ReactElement {
  return (
    <div className="mfg-btn-grid">
      {(['through', 'blind', 'buried', 'micro'] as const).map((k) => (
        <button
          key={k}
          type="button"
          data-testid={`adv-via-${k}`}
          className={`elec-btn elec-btn--sm${props.viaKind === k ? ' elec-btn--on' : ''}`}
          onClick={() => {
            props.onChange(k);
          }}
        >
          {k === 'through' ? 'Thru' : k === 'blind' ? 'Blind' : k === 'buried' ? 'Buried' : 'Micro'}
        </button>
      ))}
    </div>
  );
}

function ViaOpsSection(props: {
  readonly data: ElectronicsProjectData;
  readonly onCommit: (next: ElectronicsProjectData, label: string) => void;
  readonly onToast: (text: string, tone?: 'success' | 'warn') => void;
}): ReactElement {
  const { data } = props;
  const [viaKind, setViaKind] = useState<PcbViaKind>('micro');
  const placeAt = (): void => {
    const base =
      data.pcb2d.layerCount < 4 && (viaKind === 'buried' || viaKind === 'blind')
        ? setPcbLayerCount(data, 4)
        : data;
    const netId = base.nets[0]?.id ?? 'gnd';
    const res = placeTypedVia(base, {
      netId,
      xMm: 16 + (base.pcb2d.vias.length % 5) * 6,
      yMm: 14,
      viaKind,
    });
    if (res.error) props.onToast(res.error, 'warn');
    else {
      props.onCommit(res.data, `Place ${viaKind} via`);
      props.onToast(`Placed ${viaKind} via`, 'success');
    }
  };
  return (
    <section className="elec-section">
      <div className="elec-label">Vias, Stitch &amp; Shield</div>
      <ViaKindButtons viaKind={viaKind} onChange={setViaKind} />
      <button
        type="button"
        data-testid="adv-place-via"
        className="elec-btn elec-btn--sm"
        onClick={placeAt}
      >
        + Place {viaKind} Via
      </button>
      <div className="mfg-btn-grid">
        <button
          type="button"
          data-testid="adv-via-stitch"
          className="elec-btn elec-btn--sm"
          onClick={() => {
            const res = generateViaStitching(data, {
              netId: 'gnd',
              spacingMm: 12,
              edgeMarginMm: 4,
            });
            props.onCommit(res.data, `Via stitching (${String(res.addedCount)})`);
            props.onToast(`Added ${String(res.addedCount)} stitching vias`, 'success');
          }}
        >
          Stitch Grid
        </button>
        <button
          type="button"
          data-testid="adv-via-shield"
          className="elec-btn elec-btn--sm"
          onClick={() => {
            const target = data.pcb2d.traces[0]?.netId ?? data.nets[0]?.id ?? 'net-1';
            const res = generateViaShielding(data, {
              targetNetId: target,
              shieldNetId: 'gnd',
              spacingMm: 6,
            });
            props.onCommit(res.data, `Via shielding (${String(res.addedCount)})`);
            props.onToast(`Added ${String(res.addedCount)} shield vias`, 'success');
          }}
        >
          Shield Net
        </button>
      </div>
    </section>
  );
}

function PanelizationSection(props: {
  readonly data: ElectronicsProjectData;
  readonly onCommit: (next: ElectronicsProjectData, label: string) => void;
}): ReactElement {
  const { data } = props;
  const cfg = data.pcb2d.panelization ?? {
    enabled: false,
    cols: 2,
    rows: 2,
    gapMm: 2,
    breakawayKind: 'mouse-bites' as const,
    railWidthMm: 5,
    fiducials: true,
  };
  const layout = computePanelizationLayout(data);
  const update = (patch: Partial<typeof cfg>): void => {
    props.onCommit(setPanelizationConfig(data, { ...cfg, ...patch }), 'Update panelization');
  };
  return (
    <section className="elec-section">
      <div className="elec-label">Panelization</div>
      <label className="elec-check-row">
        <input
          type="checkbox"
          data-testid="adv-panel-toggle"
          checked={cfg.enabled}
          onChange={(ev) => {
            update({ enabled: ev.target.checked });
          }}
        />
        <span>
          Enable {String(cfg.cols)}x{String(cfg.rows)} panel array
        </span>
      </label>
      <div className="mfg-btn-grid">
        <button
          type="button"
          data-testid="adv-panel-vscore"
          className={`elec-btn elec-btn--sm${cfg.breakawayKind === 'v-score' ? ' elec-btn--on' : ''}`}
          onClick={() => {
            update({ breakawayKind: 'v-score' });
          }}
        >
          V-Score
        </button>
        <button
          type="button"
          data-testid="adv-panel-bites"
          className={`elec-btn elec-btn--sm${cfg.breakawayKind === 'mouse-bites' ? ' elec-btn--on' : ''}`}
          onClick={() => {
            update({ breakawayKind: 'mouse-bites' });
          }}
        >
          Mouse-Bites
        </button>
      </div>
      {layout && (
        <div className="mfg-summary-box" data-testid="adv-panel-size">
          <span>
            {layout.panelWidthMm.toFixed(0)}x{layout.panelHeightMm.toFixed(0)} mm
          </span>
          <span>{String(layout.instances.length)} boards</span>
        </div>
      )}
    </section>
  );
}

function AutorouterControls(props: {
  readonly scope: AutorouterScope;
  readonly effort: AutorouterEffort;
  readonly onScope: (s: AutorouterScope) => void;
  readonly onEffort: (e: AutorouterEffort) => void;
}): ReactElement {
  return (
    <>
      <div className="mfg-btn-grid">
        <button
          type="button"
          data-testid="adv-auto-scope-all"
          className={`elec-btn elec-btn--sm${props.scope === 'all' ? ' elec-btn--on' : ''}`}
          onClick={() => {
            props.onScope('all');
          }}
        >
          All Nets
        </button>
        <button
          type="button"
          data-testid="adv-auto-scope-sel"
          className={`elec-btn elec-btn--sm${props.scope === 'selected' ? ' elec-btn--on' : ''}`}
          onClick={() => {
            props.onScope('selected');
          }}
        >
          Selected Net
        </button>
      </div>
      <div className="elec-unit-row">
        {(['fast', 'balanced', 'thorough'] as const).map((e) => (
          <button
            key={e}
            type="button"
            data-testid={`adv-auto-effort-${e}`}
            className={`elec-chip${props.effort === e ? ' elec-chip--on' : ''}`}
            onClick={() => {
              props.onEffort(e);
            }}
          >
            {e === 'fast' ? 'Fast' : e === 'balanced' ? 'Bal' : 'Thor'}
          </button>
        ))}
      </div>
    </>
  );
}

function AutorouterSection(props: {
  readonly highlightedNetId: string | null;
  readonly status: string | null;
  readonly running: boolean;
  readonly onRun: (options: AutorouterOptions) => void;
  readonly onCancel: () => void;
}): ReactElement {
  const [scope, setScope] = useState<AutorouterScope>('all');
  const [effort, setEffort] = useState<AutorouterEffort>('balanced');
  return (
    <section className="elec-section">
      <div className="elec-label">Autorouter (Lazy Worker)</div>
      <AutorouterControls scope={scope} effort={effort} onScope={setScope} onEffort={setEffort} />
      <div className="mfg-btn-grid">
        <button
          type="button"
          data-testid="adv-autoroute-run"
          className="elec-btn elec-btn--on"
          disabled={props.running}
          onClick={() => {
            props.onRun({
              scope,
              selectedNetIds: props.highlightedNetId ? [props.highlightedNetId] : [],
              effort,
            });
          }}
        >
          {props.running ? 'Routing...' : 'Run Auto'}
        </button>
        <button
          type="button"
          data-testid="adv-autoroute-cancel"
          className="elec-btn elec-btn--sm"
          disabled={!props.running}
          onClick={props.onCancel}
        >
          Cancel
        </button>
      </div>
      <div className="mfg-status-box" data-testid="adv-autoroute-status">
        {props.status ?? 'Idle · worker ready'}
      </div>
    </section>
  );
}

/** Right 2D PCB panel for Phase 7 advanced routing, typed vias, stitching/shielding, panelization, and lazy-worker autorouter. */
export function PcbAdvancedRoutingPanel(props: PcbAdvancedRoutingPanelProps): ReactElement {
  return (
    <div className="elec-panel-scroll" data-testid="pcb-adv-panel">
      <div className="elec-panel-head">
        <span>Adv &amp; Autorouter</span>
        <span className="elec-badge">{String(props.data.pcb2d.vias.length)} vias</span>
      </div>
      <DiffPairSection
        data={props.data}
        activeLayer={props.activeLayer}
        onCommit={props.onCommit}
        onToast={props.onToast}
      />
      <ViaOpsSection data={props.data} onCommit={props.onCommit} onToast={props.onToast} />
      <PanelizationSection data={props.data} onCommit={props.onCommit} />
      <AutorouterSection
        highlightedNetId={props.highlightedNetId}
        status={props.autorouterStatus}
        running={props.autorouterRunning}
        onRun={props.onRunAutorouter}
        onCancel={props.onCancelAutorouter}
      />
    </div>
  );
}
