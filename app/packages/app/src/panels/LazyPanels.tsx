import {
  createElement,
  lazy,
  Suspense,
  useState,
  type ComponentProps,
  type ComponentType,
  type ReactElement,
} from 'react';
import { getLoadedLazyPanels, loadLazyPanels, type LazyPanelsModule } from './panelsLoader';

function makeLazyPanel<K extends keyof LazyPanelsModule>(key: K) {
  type Props = ComponentProps<LazyPanelsModule[K]>;
  const LazyComponent = lazy(async () => {
    const mod = await loadLazyPanels();
    return { default: mod[key] as ComponentType<object> };
  });

  function LazyPanelWrapper(props: Props): ReactElement {
    // Freeze the render path per mount so resolving the chunk never remounts an open dialog.
    const [eagerMod] = useState<LazyPanelsModule | null>(() => getLoadedLazyPanels());
    if (eagerMod !== null) {
      return createElement(eagerMod[key] as ComponentType<object>, props);
    }
    return <Suspense fallback={null}>{createElement(LazyComponent, props)}</Suspense>;
  }

  LazyPanelWrapper.displayName = `Lazy${key}`;
  return LazyPanelWrapper;
}

export const LazyAboutDialog = makeLazyPanel('AboutDialog');
export const LazyBlockedMovePrompt = makeLazyPanel('BlockedMovePrompt');
export const LazyCanvasContextMenu = makeLazyPanel('CanvasContextMenu');
export const LazyCommandSearch = makeLazyPanel('CommandSearch');
export const LazyConfirmFileDialog = makeLazyPanel('ConfirmFileDialog');
export const LazyDocumentSettingsWorkspacePanel = makeLazyPanel('DocumentSettingsWorkspacePanel');
export const LazyDrawLayersWorkspacePanel = makeLazyPanel('DrawLayersWorkspacePanel');
export const LazyExtrudeDepthHandle = makeLazyPanel('ExtrudeDepthHandle');
export const LazyExtrudePanel = makeLazyPanel('ExtrudePanel');
export const LazyFeaturesPanel = makeLazyPanel('FeaturesPanel');
export const LazyFilesMenu = makeLazyPanel('FilesMenu');
export const LazyImport3dDialog = makeLazyPanel('Import3dDialog');
export const LazyLeaveAppDialog = makeLazyPanel('LeaveAppDialog');
export const LazyLeaveToolDialog = makeLazyPanel('LeaveToolDialog');
export const LazyModelSelectLayer = makeLazyPanel('ModelSelectLayer');
export const LazyMoveGizmoOverlay = makeLazyPanel('MoveGizmoOverlay');
export const LazyMovePanel = makeLazyPanel('MovePanel');
export const LazyNewSketchPanel = makeLazyPanel('NewSketchPanel');
export const LazyNumberPad = makeLazyPanel('NumberPad');
export const LazyOutlinerPanel = makeLazyPanel('OutlinerPanel');
export const LazyOutlinerWorkspacePanel = makeLazyPanel('OutlinerWorkspacePanel');
export const LazyPickChipView = makeLazyPanel('PickChipView');
export const LazyRenameProjectDialog = makeLazyPanel('RenameProjectDialog');
export const LazySaveAsProjectDialog = makeLazyPanel('SaveAsProjectDialog');
export const LazySelectOtherMenu = makeLazyPanel('SelectOtherMenu');
export const LazySelectionBar = makeLazyPanel('SelectionBar');
export const LazySettingsMenu = makeLazyPanel('SettingsMenu');
export const LazyShareSheetDialog = makeLazyPanel('ShareSheetDialog');
export const LazyShortcutHelp = makeLazyPanel('ShortcutHelp');
export const LazyShowMenu = makeLazyPanel('ShowMenu');
export const LazySketchFaceChrome = makeLazyPanel('SketchFaceChrome');
export const LazySnapMenu = makeLazyPanel('SnapMenu');
export const LazyToolPill = makeLazyPanel('ToolPill');
export const LazyToolPopup = makeLazyPanel('ToolPopup');
