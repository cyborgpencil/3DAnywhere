import type { ReactElement } from 'react';
import { ConfirmFileDialog } from '@3da/ui';

export type RemoveImageDialogProps = {
  readonly visible: boolean;
  readonly imageName: string;
  readonly onConfirm: () => void;
  readonly onCancel: () => void;
};

/** Confirm prompt matching `pi-05-remove-and-limits` for removing a project reference image. */
export function RemoveImageDialog(props: RemoveImageDialogProps): ReactElement | null {
  return (
    <ConfirmFileDialog
      visible={props.visible}
      testId="image-remove-dialog"
      title="Remove image?"
      body={`Removes ${props.imageName} and its placement. Undo brings it back until you close the project.`}
      confirmLabel="Remove"
      confirmTestId="image-remove-confirm"
      onConfirm={props.onConfirm}
      onCancel={props.onCancel}
    />
  );
}
