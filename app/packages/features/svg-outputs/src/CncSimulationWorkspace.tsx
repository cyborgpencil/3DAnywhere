import type { ReactElement } from 'react';
import type { Point2D, Vec2Mm } from '@3da/core';
import { CncSimulationCanvas } from './CncSimulationCanvas';
import { CncSimulationPanel } from './CncSimulationPanel';
import { CncSimulationPlayer } from './CncSimulationPlayer';
import { CNC_SIM_MAX_LISTED_FLAGS } from './cncSimulation';
import type { CncPlan, CncStockBounds } from './types';
import { useCncSimulation } from './useCncSimulation';

export type CncSimulationWorkspaceProps = {
  readonly width: number;
  readonly height: number;
  readonly fileName: string;
  readonly gcode: string;
  readonly stock: CncStockBounds;
  readonly cncPlan: CncPlan;
  readonly toScreen: (ptMm: Vec2Mm) => Point2D;
  readonly onBack: () => void;
  readonly onExport: () => void;
};

/** Combines the 2.5D simulation canvas, checks panel, and playback bar inside the lazy chunk. */
export function CncSimulationWorkspace(props: CncSimulationWorkspaceProps): ReactElement {
  const toolSpecs = props.cncPlan.toolGroups
    .map((g) => g.toolSpec)
    .filter((s): s is NonNullable<typeof s> => Boolean(s));
  const sim = useCncSimulation({
    gcode: props.gcode,
    stock: props.stock,
    toolSpecs,
    onBack: props.onBack,
  });

  const listedFlags = sim.analysis ? sim.analysis.flags.slice(0, CNC_SIM_MAX_LISTED_FLAGS) : [];
  const playerDisabled =
    sim.loading ||
    Boolean(sim.error) ||
    Boolean(sim.analysis?.tooLong) ||
    (sim.analysis?.timeline.length ?? 0) === 0;

  return (
    <>
      <CncSimulationCanvas
        width={props.width}
        height={props.height}
        stock={props.stock}
        cncPlan={props.cncPlan}
        simState={sim.simState}
        listedFlags={listedFlags}
        showMode={sim.showMode}
        toScreen={props.toScreen}
      />
      <CncSimulationPanel
        fileName={props.fileName}
        loading={sim.loading}
        progress={sim.progress}
        error={sim.error}
        analysis={sim.analysis}
        simState={sim.simState}
        showMode={sim.showMode}
        onShowModeChange={sim.setShowMode}
        onJumpToMove={sim.jumpToMove}
        onBack={props.onBack}
        onExport={props.onExport}
      />
      <CncSimulationPlayer
        disabled={playerDisabled}
        isPlaying={sim.isPlaying}
        speed={sim.speed}
        scrubValue={sim.scrubValue}
        timeSec={sim.simState?.timeSec ?? 0}
        totalCutTimeSec={sim.analysis?.totalCutTimeSec ?? 0}
        line={sim.simState?.line ?? 0}
        totalLines={sim.analysis?.parsed.totalLines ?? 0}
        onTogglePlay={sim.togglePlay}
        onStepBack={() => {
          sim.stepMove(-1);
        }}
        onStepForward={() => {
          sim.stepMove(1);
        }}
        onSpeedChange={sim.setSpeed}
        onScrub={sim.scrubTo}
      />
    </>
  );
}
