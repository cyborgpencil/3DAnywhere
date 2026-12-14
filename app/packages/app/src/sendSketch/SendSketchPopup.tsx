import { useEffect, useMemo, useRef, type CSSProperties, type ReactElement } from 'react';
import type { NodeId, ProjectDocument } from '@3da/core';
import {
  collectSendSketchTargets,
  type SendSketchOutlinerTarget,
  type SendSketchTarget,
} from './sendSketchEntities';

export type SendSketchPopupProps = {
  readonly open: boolean;
  readonly doc: ProjectDocument;
  readonly sourceSketchId: NodeId | null;
  readonly selectedCount: number;
  readonly innerScreen?: boolean | undefined;
  readonly onSelectTarget: (target: SendSketchTarget) => void;
  readonly onClose: () => void;
};

const TARGET_BTN_STYLE: CSSProperties = {
  minHeight: '44px',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: '8px',
  padding: '8px 12px',
  borderRadius: '10px',
  border: '1px solid #373e47',
  background: '#1a1e23',
  color: '#e6eaee',
  fontSize: '12px',
  textAlign: 'left',
  cursor: 'pointer',
};

const NEW_SKETCH_BTN_STYLE: CSSProperties = {
  ...TARGET_BTN_STYLE,
  border: '1px solid #2ec4c6',
  background: 'rgba(46, 196, 198, 0.14)',
  color: '#8cf5f6',
  fontSize: '12.5px',
  fontWeight: 600,
};

const CANCEL_BTN_STYLE: CSSProperties = {
  minHeight: '44px',
  minWidth: '84px',
  padding: '0 14px',
  borderRadius: '10px',
  border: '1px solid #3c434d',
  background: '#1b1f24',
  color: '#d5dce2',
  fontSize: '12px',
  fontWeight: 600,
  cursor: 'pointer',
};

const BADGE_STYLE: CSSProperties = {
  fontSize: '10px',
  color: '#9aa4ae',
  background: '#121518',
  border: '1px solid #2e343c',
  borderRadius: '6px',
  padding: '2px 6px',
  flexShrink: 0,
};

function overlayStyle(isInnerScreen: boolean): CSSProperties {
  return {
    position: 'fixed',
    inset: 0,
    zIndex: 60,
    display: 'flex',
    alignItems: 'center',
    justifyContent: isInnerScreen ? 'flex-end' : 'center',
    background: 'rgba(10, 12, 14, 0.52)',
    padding: isInnerScreen ? '16px 80px 16px 384px' : '16px',
  };
}

function dialogStyle(isInnerScreen: boolean): CSSProperties {
  return {
    width: isInnerScreen ? 'min(284px, calc(100vw - 468px))' : 'min(336px, calc(100vw - 32px))',
    maxHeight: 'min(440px, calc(100vh - 48px))',
    background: '#25292ef8',
    border: '1px solid #3d444d',
    borderRadius: '14px',
    padding: '14px',
    boxShadow: '0 16px 40px rgba(0, 0, 0, 0.72)',
    color: '#e6eaee',
    display: 'flex',
    flexDirection: 'column',
    gap: '10px',
    outline: 'none',
  };
}

function SendSketchTargetRows(props: {
  readonly targets: readonly SendSketchOutlinerTarget[];
  readonly onSelectTarget: (target: SendSketchTarget) => void;
}): ReactElement {
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '6px',
        overflowY: 'auto',
        paddingRight: '2px',
      }}
    >
      {props.targets.map((item) => (
        <button
          key={item.id}
          type="button"
          data-testid={`send-sketch-target-${item.id}`}
          onClick={() => {
            props.onSelectTarget({ kind: 'node', nodeId: item.id });
          }}
          style={TARGET_BTN_STYLE}
        >
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {item.name}
          </span>
          <span style={BADGE_STYLE}>{item.detail}</span>
        </button>
      ))}
    </div>
  );
}

function SendSketchHeader(props: { readonly selectedCount: number }): ReactElement {
  return (
    <>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '8px',
        }}
      >
        <span style={{ fontSize: '13.5px', fontWeight: 700, color: '#ffffff' }}>Send sketch</span>
        <span
          style={{ ...BADGE_STYLE, fontSize: '11px', background: '#171a1e', padding: '2px 7px' }}
        >
          {props.selectedCount} selected
        </span>
      </div>
      <p style={{ margin: 0, fontSize: '11.5px', color: '#a5afb9' }}>
        Move selected sketch parts into a new sketch or any Outliner item.
      </p>
    </>
  );
}

/** Modal target picker for moving selected sketch entities to a new sketch or any Outliner item. */
export function SendSketchPopup(props: SendSketchPopupProps): ReactElement | null {
  const panelRef = useRef<HTMLDivElement>(null);
  const targets = useMemo(() => {
    if (!props.open || !props.sourceSketchId) return [];
    return collectSendSketchTargets(props.doc, props.sourceSketchId);
  }, [props.doc, props.open, props.sourceSketchId]);

  useEffect(() => {
    if (!props.open) return;
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        props.onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    panelRef.current?.focus();
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [props]);

  if (!props.open || !props.sourceSketchId) return null;
  const isInnerScreen = Boolean(props.innerScreen);

  return (
    <div
      style={overlayStyle(isInnerScreen)}
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) props.onClose();
      }}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label="Send sketch entities"
        data-testid="send-sketch-popup"
        style={dialogStyle(isInnerScreen)}
      >
        <SendSketchHeader selectedCount={props.selectedCount} />
        <button
          type="button"
          data-testid="send-sketch-target-new"
          onClick={() => {
            props.onSelectTarget({ kind: 'new-sketch' });
          }}
          style={NEW_SKETCH_BTN_STYLE}
        >
          <span>+ New sketch</span>
          <span style={{ fontSize: '10.5px', color: '#6ee7e9' }}>Same plane</span>
        </button>
        <SendSketchTargetRows targets={targets} onSelectTarget={props.onSelectTarget} />
        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <button
            type="button"
            data-testid="send-sketch-cancel"
            onClick={props.onClose}
            style={CANCEL_BTN_STYLE}
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
