import { useState } from 'react';
import type { CamStockSetup } from '@3da/core';
import type {
  Cam25dDraft,
  Cam4AxisDraft,
  CamRotaryToolpathResult,
  CamToolpathResult,
  CylinderSimulationResult,
  DrillingDraft,
  DrillingToolpathResult,
  FinishingDraft,
  RoughingDraft,
  StockSimulationResult,
} from './camFeature';
import type { CamFeatureModule } from './camLoader';
import type { CamPanelKind } from './camPanelTypes';

/** Ephemeral UI drafts and latest results held while CAM Mode is open. */
export function useCamDrafts() {
  const [active, setActive] = useState(false);
  const [feature, setFeature] = useState<CamFeatureModule | null>(null);
  const [panel, setPanel] = useState<CamPanelKind>('none');
  const [setupDraft, setSetupDraft] = useState<CamStockSetup | null>(null);
  const [finishingDraft, setFinishingDraft] = useState<FinishingDraft | null>(null);
  const [roughingDraft, setRoughingDraft] = useState<RoughingDraft | null>(null);
  const [drillingDraft, setDrillingDraft] = useState<DrillingDraft | null>(null);
  const [draft25d, setDraft25d] = useState<Cam25dDraft | null>(null);
  const [draft4Axis, setDraft4Axis] = useState<Cam4AxisDraft | null>(null);
  const [opResults, setOpResults] = useState<Readonly<Record<string, CamToolpathResult>>>({});
  const [activeToolId, setActiveToolId] = useState('tool-ball-3');
  const [busy, setBusy] = useState(false);
  const [progressText, setProgressText] = useState<string | null>(null);
  const [result, setResult] = useState<CamToolpathResult | null>(null);
  const [rotaryResult, setRotaryResult] = useState<CamRotaryToolpathResult | null>(null);
  const [cylSimResult, setCylSimResult] = useState<CylinderSimulationResult | null>(null);
  const [drillResult, setDrillResult] = useState<DrillingToolpathResult | null>(null);
  const [simResult, setSimResult] = useState<StockSimulationResult | null>(null);
  const [ncText, setNcText] = useState<string | null>(null);
  return {
    active,
    setActive,
    feature,
    setFeature,
    panel,
    setPanel,
    setupDraft,
    setSetupDraft,
    finishingDraft,
    setFinishingDraft,
    roughingDraft,
    setRoughingDraft,
    drillingDraft,
    setDrillingDraft,
    draft25d,
    setDraft25d,
    draft4Axis,
    setDraft4Axis,
    opResults,
    setOpResults,
    activeToolId,
    setActiveToolId,
    busy,
    setBusy,
    progressText,
    setProgressText,
    result,
    setResult,
    rotaryResult,
    setRotaryResult,
    cylSimResult,
    setCylSimResult,
    drillResult,
    setDrillResult,
    simResult,
    setSimResult,
    ncText,
    setNcText,
  };
}
