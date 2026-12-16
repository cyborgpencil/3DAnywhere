import { useEffect, type ReactElement } from 'react';
import type {
  NodeId,
  SvgDocumentBackground,
  SvgDocumentExportSettings,
  SvgDocumentNode,
  SvgDocumentPresetId,
  SvgDocumentUnit,
  SvgDocumentViewBox,
} from '@3da/core';
import { UiIcon } from '../components/Icons';
import {
  DocumentAppearanceAndExportSection,
  DocumentSizeSection,
  DocumentViewBoxSection,
} from './DocumentSettingsSections';
import './drawDocument.css';

export type DocumentSettingsPatch = {
  readonly name?: string | undefined;
  readonly preset?: SvgDocumentPresetId | undefined;
  readonly widthMm?: number | undefined;
  readonly heightMm?: number | undefined;
  readonly units?: SvgDocumentUnit | undefined;
  readonly viewBox?: SvgDocumentViewBox | undefined;
  readonly background?: SvgDocumentBackground | undefined;
  readonly exportSettings?: SvgDocumentExportSettings | undefined;
  readonly locked?: boolean | undefined;
};

export type DocumentSettingsPanelProps = {
  readonly documents: readonly SvgDocumentNode[];
  readonly activeDocumentId: NodeId | null;
  readonly onSelectDocument: (docId: NodeId) => void;
  readonly onAddDocument: () => void;
  readonly onUpdateDocument: (docId: NodeId, patch: DocumentSettingsPatch) => void;
  readonly onCreateSketchInDoc: (docId: NodeId) => void;
  readonly onExportDocumentSvg: (docId: NodeId) => void;
  readonly onDeleteDocument: (docId: NodeId) => void;
  readonly onClose: () => void;
};

function DocumentTabsRow(props: {
  readonly documents: readonly SvgDocumentNode[];
  readonly activeDoc: SvgDocumentNode;
  readonly onSelectDocument: (id: NodeId) => void;
}): ReactElement {
  return (
    <div className="draw-document-panel__tabs">
      {props.documents.map((doc) => (
        <button
          key={doc.id}
          type="button"
          className={`draw-document-panel__chip${doc.id === props.activeDoc.id ? ' is-active' : ''}`}
          data-testid={`draw-doc-select-${doc.id}`}
          onClick={() => {
            props.onSelectDocument(doc.id);
          }}
        >
          {doc.name}
        </button>
      ))}
    </div>
  );
}

function DocumentActionsFooter(props: {
  readonly activeDoc: SvgDocumentNode;
  readonly onCreateSketchInDoc: (docId: NodeId) => void;
  readonly onExportDocumentSvg: (docId: NodeId) => void;
  readonly onUpdateDocument: (docId: NodeId, patch: DocumentSettingsPatch) => void;
  readonly onDeleteDocument: (docId: NodeId) => void;
}): ReactElement {
  const activeDoc = props.activeDoc;
  return (
    <div className="draw-document-panel__actions">
      <button
        type="button"
        className="draw-document-panel__btn draw-document-panel__btn--primary"
        data-testid="draw-doc-new-sketch"
        disabled={activeDoc.locked}
        onClick={() => {
          props.onCreateSketchInDoc(activeDoc.id);
        }}
      >
        + New Sketch in Doc
      </button>
      <button
        type="button"
        className="draw-document-panel__btn"
        data-testid="draw-doc-export-svg"
        onClick={() => {
          props.onExportDocumentSvg(activeDoc.id);
        }}
      >
        Export SVG…
      </button>
      <button
        type="button"
        className="draw-document-panel__btn"
        data-testid="draw-doc-lock"
        data-locked={activeDoc.locked ? 'true' : 'false'}
        onClick={() => {
          props.onUpdateDocument(activeDoc.id, { locked: !activeDoc.locked });
        }}
      >
        {activeDoc.locked ? 'Unlock' : 'Lock'}
      </button>
      <button
        type="button"
        className="draw-document-panel__btn draw-document-panel__btn--danger"
        data-testid="draw-doc-delete"
        disabled={activeDoc.locked}
        onClick={() => {
          props.onDeleteDocument(activeDoc.id);
        }}
      >
        Delete Doc
      </button>
    </div>
  );
}

function DocumentPanelBody(props: {
  readonly documents: readonly SvgDocumentNode[];
  readonly activeDoc: SvgDocumentNode | null;
  readonly onSelectDocument: (docId: NodeId) => void;
  readonly onAddDocument: () => void;
  readonly onUpdateDocument: (docId: NodeId, patch: DocumentSettingsPatch) => void;
  readonly onCreateSketchInDoc: (docId: NodeId) => void;
  readonly onExportDocumentSvg: (docId: NodeId) => void;
  readonly onDeleteDocument: (docId: NodeId) => void;
}): ReactElement {
  if (props.documents.length === 0 || !props.activeDoc) {
    return (
      <div className="draw-document-panel__section">
        <button
          type="button"
          className="draw-document-panel__btn draw-document-panel__btn--primary"
          data-testid="draw-doc-create-empty"
          onClick={props.onAddDocument}
        >
          + Create A4 SVG Document
        </button>
      </div>
    );
  }
  const activeDoc = props.activeDoc;
  return (
    <>
      <DocumentTabsRow
        documents={props.documents}
        activeDoc={activeDoc}
        onSelectDocument={props.onSelectDocument}
      />
      <DocumentSizeSection
        activeDoc={activeDoc}
        onUpdate={(patch) => {
          props.onUpdateDocument(activeDoc.id, patch);
        }}
      />
      <DocumentViewBoxSection
        activeDoc={activeDoc}
        onUpdate={(patch) => {
          props.onUpdateDocument(activeDoc.id, patch);
        }}
      />
      <DocumentAppearanceAndExportSection
        activeDoc={activeDoc}
        onUpdate={(patch) => {
          props.onUpdateDocument(activeDoc.id, patch);
        }}
      />
      <DocumentActionsFooter
        activeDoc={activeDoc}
        onCreateSketchInDoc={props.onCreateSketchInDoc}
        onExportDocumentSvg={props.onExportDocumentSvg}
        onUpdateDocument={props.onUpdateDocument}
        onDeleteDocument={props.onDeleteDocument}
      />
    </>
  );
}

/** Lazy-loaded SVG Document Artboard settings panel for sizing, viewBox, background & export defaults. */
export function DocumentSettingsPanel(props: DocumentSettingsPanelProps): ReactElement {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.preventDefault();
        props.onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [props]);

  const activeDoc =
    props.documents.find((d) => d.id === props.activeDocumentId) ?? props.documents[0] ?? null;

  return (
    <section
      className="draw-document-panel"
      aria-label="Document Settings"
      data-testid="draw-document-panel"
    >
      <div className="draw-document-panel__head">
        <span className="draw-document-panel__title">Document Settings</span>
        <button
          type="button"
          className="draw-document-panel__btn"
          data-testid="draw-doc-add"
          onClick={props.onAddDocument}
        >
          + New
        </button>
        <button
          type="button"
          className="draw-document-panel__btn"
          aria-label="Close Document Settings"
          data-testid="draw-doc-close"
          onClick={props.onClose}
        >
          <UiIcon name="x" size={14} />
        </button>
      </div>
      <DocumentPanelBody
        documents={props.documents}
        activeDoc={activeDoc}
        onSelectDocument={props.onSelectDocument}
        onAddDocument={props.onAddDocument}
        onUpdateDocument={props.onUpdateDocument}
        onCreateSketchInDoc={props.onCreateSketchInDoc}
        onExportDocumentSvg={props.onExportDocumentSvg}
        onDeleteDocument={props.onDeleteDocument}
      />
    </section>
  );
}
