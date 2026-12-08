import { useRef, useState, type ReactElement } from 'react';
import { isContainerNode, type NodeId, type ProjectDocument } from '@3da/core';
import {
  DialogActionButtons,
  DialogSegmentedRow,
  handleDialogContainerKeyDown,
  useDialogAutoFocus,
} from '@3da/ui';

export type NewComponentCardProps = {
  readonly doc: ProjectDocument;
  readonly initialParentId: NodeId;
  readonly onCreate: (args: {
    readonly name: string;
    readonly parentId: NodeId;
    readonly activate: boolean;
  }) => void;
  readonly onCancel: () => void;
};

const ACTIVATE_OPTIONS = [
  { value: 'on', label: 'On', testId: 'new-component-activate-on' },
  { value: 'off', label: 'Off', testId: 'new-component-activate-off' },
] as const;

function nextDefaultComponentName(doc: ProjectDocument): string {
  const used = new Set(Object.values(doc.nodes).map((n) => n.name));
  let n = 2;
  while (used.has(`Component ${String(n)}`)) n += 1;
  return `Component ${String(n)}`;
}

function NewComponentFields(props: {
  readonly name: string;
  readonly parentId: NodeId;
  readonly activate: 'on' | 'off';
  readonly parentOptions: readonly { readonly id: NodeId; readonly name: string }[];
  readonly onNameChange: (name: string) => void;
  readonly onParentChange: (id: NodeId) => void;
  readonly onActivateChange: (val: 'on' | 'off') => void;
}): ReactElement {
  return (
    <>
      <div className="dlg-row">
        <span className="dlg-row__label">Name</span>
        <input
          type="text"
          className="dlg-field"
          style={{ textAlign: 'left', fontWeight: 500, minWidth: '132px' }}
          data-testid="new-component-name"
          value={props.name}
          onChange={(e) => {
            props.onNameChange(e.target.value);
          }}
        />
      </div>
      <div className="dlg-row">
        <span className="dlg-row__label">Parent</span>
        <select
          className="dlg-field"
          style={{ textAlign: 'left', fontWeight: 500, minWidth: '132px' }}
          data-testid="new-component-parent"
          value={props.parentId}
          onChange={(e) => {
            props.onParentChange(e.target.value);
          }}
        >
          {props.parentOptions.map((opt) => (
            <option key={opt.id} value={opt.id}>
              {opt.name}
            </option>
          ))}
        </select>
      </div>
      <DialogSegmentedRow
        label="Activate"
        options={ACTIVATE_OPTIONS}
        selectedValue={props.activate}
        onSelect={(v) => {
          props.onActivateChange(v as 'on' | 'off');
        }}
      />
    </>
  );
}

/** `New component` dialog (`C27`, `asm-02-new-component-card`): Name, Parent, Activate now. */
export function NewComponentCard(props: NewComponentCardProps): ReactElement {
  const { doc } = props;
  const panelRef = useRef<HTMLDivElement>(null);
  const [name, setName] = useState(() => nextDefaultComponentName(doc));
  const [parentId, setParentId] = useState<NodeId>(props.initialParentId);
  const [activate, setActivate] = useState<'on' | 'off'>('on');
  useDialogAutoFocus(panelRef, { onEscape: props.onCancel });

  const parentOptions = Object.values(doc.nodes).filter(
    (n) => (n.kind === 'assembly' || n.kind === 'component') && isContainerNode(n),
  );

  const submit = (): void => {
    if (name.trim().length === 0) return;
    props.onCreate({
      name: name.trim(),
      parentId,
      activate: activate === 'on',
    });
  };

  return (
    <div
      ref={panelRef}
      tabIndex={-1}
      role="dialog"
      aria-label="New component"
      className="dlg-card"
      style={{ position: 'fixed', right: '300px', top: '96px', zIndex: 31, width: '252px' }}
      data-testid="new-component-card"
      onKeyDown={(e) => {
        handleDialogContainerKeyDown(e, name.trim().length === 0, submit);
      }}
    >
      <div className="outliner-header__title" style={{ marginBottom: '8px', cursor: 'default' }}>
        New component
      </div>
      <NewComponentFields
        name={name}
        parentId={parentId}
        activate={activate}
        parentOptions={parentOptions}
        onNameChange={setName}
        onParentChange={setParentId}
        onActivateChange={setActivate}
      />
      <DialogActionButtons
        cancelLabel="Cancel"
        applyLabel="Create"
        applyDisabled={name.trim().length === 0}
        disabledReason="Enter a component name"
        readyGlow
        cancelTestId="new-component-cancel"
        applyTestId="new-component-apply"
        onCancel={props.onCancel}
        onApply={submit}
      />
    </div>
  );
}
