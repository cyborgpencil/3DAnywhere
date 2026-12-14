import type { ReactElement } from 'react';
import { RailFlyout, type RailFlyoutItem } from './RailFlyout';

export type ModifyFlyoutProps = {
  readonly offsetOpen?: boolean | undefined;
  readonly trimOpen?: boolean | undefined;
  readonly mirrorOpen?: boolean | undefined;
  readonly hatchOpen?: boolean | undefined;
  readonly strokeOutlineOpen?: boolean | undefined;
  readonly combineRegionsOpen?: boolean | undefined;
  readonly sendSketchOpen?: boolean | undefined;
  readonly onSelectOffset?: (() => void) | undefined;
  readonly onSelectTrim?: (() => void) | undefined;
  readonly onSelectMirror?: (() => void) | undefined;
  readonly onSelectHatch?: (() => void) | undefined;
  readonly onSelectStrokeOutline?: (() => void) | undefined;
  readonly onSelectCombineRegions?: (() => void) | undefined;
  readonly onSelectSendSketch?: (() => void) | undefined;
  readonly onButtonHint?: ((hint: string | null) => void) | undefined;
};

function buildModifyItems(props: ModifyFlyoutProps): RailFlyoutItem[] {
  const items: RailFlyoutItem[] = [];
  if (props.onSelectOffset) {
    items.push({
      id: 'offset',
      label: 'Offset',
      icon: 'modify',
      testId: 'modify-offset',
      active: Boolean(props.offsetOpen),
      onChoose: props.onSelectOffset,
    });
  }
  if (props.onSelectTrim) {
    items.push({
      id: 'trim',
      label: 'Trim',
      icon: 'trim',
      shortcut: 'T',
      testId: 'modify-trim',
      active: Boolean(props.trimOpen),
      onChoose: props.onSelectTrim,
    });
  }
  if (props.onSelectMirror) {
    items.push({
      id: 'mirror',
      label: 'Mirror',
      icon: 'mirror',
      testId: 'modify-mirror',
      active: Boolean(props.mirrorOpen),
      onChoose: props.onSelectMirror,
    });
  }
  if (props.onSelectHatch) {
    items.push({
      id: 'hatch',
      label: 'Hatch fill',
      icon: 'hatch',
      testId: 'modify-hatch',
      active: Boolean(props.hatchOpen),
      onChoose: props.onSelectHatch,
    });
  }
  if (props.onSelectStrokeOutline) {
    items.push({
      id: 'stroke-outline',
      label: 'Stroke to outline',
      icon: 'strokeOutline',
      testId: 'modify-stroke-outline',
      active: Boolean(props.strokeOutlineOpen),
      onChoose: props.onSelectStrokeOutline,
    });
  }
  if (props.onSelectCombineRegions) {
    items.push({
      id: 'combine-regions',
      label: 'Combine regions',
      icon: 'boolean',
      testId: 'modify-combine-regions',
      active: Boolean(props.combineRegionsOpen),
      onChoose: props.onSelectCombineRegions,
    });
  }
  if (props.onSelectSendSketch) {
    items.push({
      id: 'send-sketch',
      label: 'Send sketch…',
      icon: 'move',
      testId: 'modify-send-sketch',
      active: Boolean(props.sendSketchOpen),
      onChoose: props.onSelectSendSketch,
    });
  }
  return items;
}

/** Sketch left-rail Modify button with flyout menu listing built Modify/artwork tools. */
export function ModifyFlyout(props: ModifyFlyoutProps): ReactElement | null {
  const items = buildModifyItems(props);
  if (items.length === 0) return null;
  return (
    <RailFlyout
      testId="rail-modify"
      menuTestId="modify-flyout"
      label="Modify"
      tooltip="Modify"
      icon="modify"
      items={items}
      onButtonHint={props.onButtonHint}
    />
  );
}
