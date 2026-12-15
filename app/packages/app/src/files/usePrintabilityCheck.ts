import { useEffect, useRef, useState } from 'react';
import { isFeatureEnabled } from '@3da/core';
import type { PrintabilityOverlayVisual, WorldSolidMesh } from '@3da/render';
import type { FilePrintabilitySummary } from '@3da/ui';
import { loadFileTransfer } from './fileTransferLoader';

export type PrintabilityCheckState = {
  readonly enabled: boolean;
  readonly summary: FilePrintabilitySummary | null;
  readonly overlay: PrintabilityOverlayVisual | null;
  readonly onToggle: (() => void) | undefined;
};

/**
 * Lazily computes pre-export overhang (`>45 deg`), thin-wall (`<1.2 mm`), and bed-contact
 * metrics and viewport highlight geometry behind `printabilityCheck`.
 */
export function usePrintabilityCheck(solids: readonly WorldSolidMesh[]): PrintabilityCheckState {
  const supported = isFeatureEnabled('printabilityCheck');
  const [enabled, setEnabled] = useState(false);
  const [summary, setSummary] = useState<FilePrintabilitySummary | null>(null);
  const [overlay, setOverlay] = useState<PrintabilityOverlayVisual | null>(null);
  const revRef = useRef(0);

  useEffect(() => {
    if (!supported || !enabled) {
      setSummary(null);
      setOverlay(null);
      return undefined;
    }
    const controller = new AbortController();
    const realSolids = solids.filter((s) => !s.preview && !s.ghost);
    void (async () => {
      const mod = await loadFileTransfer();
      if (controller.signal.aborted) return;
      revRef.current += 1;
      const result = mod.analyzeMeshesPrintability(
        realSolids.map((s) => ({
          positionsMm: s.mesh.positionsMm,
          indices: s.mesh.indices,
          triangleCount: s.mesh.triangleCount,
        })),
        {},
        revRef.current,
      );
      setSummary(result.summary);
      setOverlay({
        revision: result.revision,
        overhangPositions: result.overhangPositions,
        thinWallPositions: result.thinWallPositions,
        bedContactPositions: result.bedContactPositions,
      });
    })().catch(() => {
      if (!controller.signal.aborted) {
        setSummary(null);
        setOverlay(null);
      }
    });
    return () => {
      controller.abort();
    };
  }, [supported, enabled, solids]);

  return {
    enabled: supported && enabled,
    summary: supported && enabled ? summary : null,
    overlay: supported && enabled ? overlay : null,
    onToggle: supported
      ? () => {
          setEnabled((cur) => !cur);
        }
      : undefined,
  };
}
