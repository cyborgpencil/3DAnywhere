import { type ReactElement } from 'react';
import {
  type FeatureHostContext,
  type ModelSelectionRef,
  type ProjectDocument,
  type WorldSolidMesh,
} from '@3da/core';
import { useMaterialsSession } from './useMaterialsSession';

export type MaterialsSessionHostProps = {
  readonly host: FeatureHostContext;
  readonly doc: ProjectDocument;
  readonly solids: readonly WorldSolidMesh[];
  readonly selectedSolids?: readonly ModelSelectionRef[] | undefined;
  readonly panelOpen: boolean;
};

/** Lazily mounted React host for the Materials mode panel and command dispatch. */
export function MaterialsSessionHost({
  host,
  doc,
  solids,
  selectedSolids,
  panelOpen,
}: MaterialsSessionHostProps): ReactElement | null {
  const session = useMaterialsSession({
    host,
    doc,
    solids,
    selectedSolids,
    registerModeSlot: false,
  });
  return panelOpen ? <>{session.panelChrome}</> : null;
}
