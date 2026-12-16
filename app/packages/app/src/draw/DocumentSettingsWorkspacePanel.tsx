import { useSyncExternalStore, type ReactElement } from 'react';
import { removeSvgDocumentCommand, updateSvgDocumentCommand } from '@3da/core';
import { DocumentSettingsPanel } from '@3da/ui';
import { openExportSvgForDocument } from '../files/svgSession';
import type { AppRuntime } from '../runtime';
import {
  closeDocumentSettingsPanel,
  collectSvgDocumentNodes,
  createSketchInsideDocument,
  createSvgDocumentInStore,
  getDrawLayersUiSnapshot,
  setActiveSvgDocumentId,
  subscribeDrawLayersUi,
} from './drawLayersState';

/** Lazy-loaded SVG Document Settings workspace panel wired to SvgDocumentNode commands. */
export function DocumentSettingsWorkspacePanel({
  runtime,
}: {
  readonly runtime: AppRuntime;
}): ReactElement {
  const doc = useSyncExternalStore(runtime.store.subscribe, runtime.store.getDocument);
  const ui = useSyncExternalStore(subscribeDrawLayersUi, getDrawLayersUiSnapshot);
  const documents = collectSvgDocumentNodes(doc);

  return (
    <DocumentSettingsPanel
      documents={documents}
      activeDocumentId={ui.activeDocumentId}
      onSelectDocument={(docId) => {
        setActiveSvgDocumentId(docId);
      }}
      onAddDocument={() => {
        createSvgDocumentInStore(runtime, 'a4');
      }}
      onUpdateDocument={(docId, patch) => {
        runtime.store.dispatch(updateSvgDocumentCommand(docId, patch));
      }}
      onCreateSketchInDoc={(docId) => {
        createSketchInsideDocument(runtime, docId);
        closeDocumentSettingsPanel();
      }}
      onExportDocumentSvg={(docId) => {
        setActiveSvgDocumentId(docId);
        openExportSvgForDocument(docId);
      }}
      onDeleteDocument={(docId) => {
        runtime.store.dispatch(removeSvgDocumentCommand(docId, 'keep-sketches'));
        if (ui.activeDocumentId === docId) {
          setActiveSvgDocumentId(null);
        }
      }}
      onClose={closeDocumentSettingsPanel}
    />
  );
}
