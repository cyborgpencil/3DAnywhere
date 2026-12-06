// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import {
  addImageCommand,
  createDefaultCamera,
  createDocument,
  createDocumentStore,
  type ImageNode,
  type PlaneNode,
} from '@3da/core';
import type { OutlinerRow } from '@3da/ui';
import { buildOutlinerRows } from '../../3d-view/src/outliner';
import {
  PLACE_IMAGE_OFFSET_KEY,
  PlaceImagePanel,
  SCALE_IMAGE_DISTANCE_KEY,
  ScaleImagePanel,
  buildProjectImageOutlinerRows,
  collectOffsetPlanes,
  computeLookAtImageCamera,
  computeScaleSpanPx,
  computeTwoPointScale,
  createImageNode,
  formatImagePlacementSummary,
  formatScaleRatioReadout,
  formatScaledImageSize,
  imagePixelToPlanePoint,
  imageWorldPlaneFrame,
  pickFaceSourceForImage,
  planePointToImagePixel,
  resolvePlacementFromSource,
  screenPointToImagePlane,
  syncDocumentFaceImages,
  type ImageHostAdapters,
} from './index';

function sampleImage(overrides: Partial<ImageNode> = {}): ImageNode {
  return {
    ...createImageNode({
      id: 'img-1',
      folderId: 'folder-img',
      name: 'bracket-ref.png',
      fileName: 'bracket-ref.png',
      mime: 'image/png',
      byteLength: 512,
      pixelWidth: 800,
      pixelHeight: 600,
    }),
    ...overrides,
  };
}

function makeAdapters(overrides: Partial<ImageHostAdapters> = {}): ImageHostAdapters {
  return {
    resolveFacePlaneStatus: () => ({
      ok: true,
      plane: {
        originMm: { x: 0, y: 0, z: 30 },
        normal: { x: 0, y: 0, z: 1 },
        xAxis: { x: 1, y: 0, z: 0 },
      },
    }),
    isFaceStillPlanar: () => true,
    evaluateSelectedFace: () => ({
      ok: true,
      label: 'Extrude 1 · Top face',
      featureId: 'feat-ext',
      role: 'top',
      plane: {
        originMm: { x: 0, y: 0, z: 30 },
        normal: { x: 0, y: 0, z: 1 },
        xAxis: { x: 1, y: 0, z: 0 },
      },
    }),
    formatFaceRoleLabel: (role, featureName) => `${featureName} · ${role}`,
    lookAtPlaneFrame: (cam) => cam,
    fitCameraToSketchPoints: (cam) => ({ ...cam, zoom: 1.75 }),
    ...overrides,
  };
}

describe('imagePlacement and sync', () => {
  it('resolves base XY/XZ/YZ, user offset planes, and offsetMm correctly', () => {
    let doc = createDocument({ name: 'PlaceDoc' });
    const offsetPlane: PlaneNode = {
      id: 'plane-off',
      kind: 'plane',
      name: 'Mid Plane',
      parentId: doc.rootAssemblyId,
      visible: true,
      locked: false,
      source: { kind: 'offset', referencePlaneId: 'plane-xy', offsetMm: 15 },
      originMm: { x: 0, y: 0, z: 15 },
      normal: { x: 0, y: 0, z: 1 },
      xAxis: { x: 1, y: 0, z: 0 },
    };
    doc = { ...doc, nodes: { ...doc.nodes, [offsetPlane.id]: offsetPlane } };
    expect(collectOffsetPlanes(doc).map((p) => p.name)).toEqual(['Mid Plane']);

    const adapters = makeAdapters();
    const xz = resolvePlacementFromSource({
      doc,
      built: null,
      solids: [],
      source: { kind: 'base', plane: 'XZ' },
      offsetMm: 5,
      adapters,
    });
    expect(xz.normal).toEqual({ x: 0, y: -1, z: 0 });
    expect(imageWorldPlaneFrame(xz).origin).toEqual({ x: 0, y: -5, z: 0 });

    const off = resolvePlacementFromSource({
      doc,
      built: null,
      solids: [],
      source: { kind: 'offset', referencePlaneId: 'plane-off', offsetMm: 10 },
      offsetMm: 4,
      adapters,
    });
    expect(off.originMm).toEqual({ x: 0, y: 0, z: 25 });
    expect(imageWorldPlaneFrame(off).origin).toEqual({ x: 0, y: 0, z: 29 });

    const docMissingPlane = { ...doc, nodes: { ...doc.nodes } };
    delete docMissingPlane.nodes['plane-off'];
    const brokenOff = resolvePlacementFromSource({
      doc: docMissingPlane,
      built: null,
      solids: [],
      source: { kind: 'offset', referencePlaneId: 'plane-off', offsetMm: 10 },
      offsetMm: 4,
      current: off,
      adapters,
    });
    expect(brokenOff.fixedPlacement).toBe(true);
    expect(brokenOff.originMm).toEqual({ x: 0, y: 0, z: 25 });
  });

  it('tracks selected face updates and falls back to Fixed placement when missing or curved', () => {
    const doc = createDocument({ name: 'FaceDoc' });
    const adapters = makeAdapters();
    const picked = pickFaceSourceForImage({
      doc,
      built: { solidCount: 1 },
      solids: [{}],
      selectedSolids: [{}],
      offsetMm: 2,
      adapters,
    });
    expect(picked.ok).toBe(true);
    if (!picked.ok) throw new Error('expected face pick');
    expect(picked.placement.originMm).toEqual({ x: 0, y: 0, z: 30 });

    const img = sampleImage({ placement: picked.placement });
    const withImage = { ...doc, nodes: { ...doc.nodes, [img.id]: img } };

    const moved = syncDocumentFaceImages(
      withImage,
      { solidCount: 1 },
      [{}],
      makeAdapters({
        resolveFacePlaneStatus: () => ({
          ok: true,
          plane: {
            originMm: { x: 0, y: 0, z: 45 },
            normal: { x: 0, y: 0, z: 1 },
            xAxis: { x: 1, y: 0, z: 0 },
          },
        }),
      }),
    );
    expect(moved).toHaveLength(1);
    expect(moved[0]?.placement.originMm).toEqual({ x: 0, y: 0, z: 45 });
    expect(moved[0]?.placement.fixedPlacement).toBeUndefined();

    const curved = syncDocumentFaceImages(
      withImage,
      { solidCount: 1 },
      [{}],
      makeAdapters({ isFaceStillPlanar: () => false }),
    );
    expect(curved[0]?.placement.fixedPlacement).toBe(true);
    expect(curved[0]?.placement.originMm).toEqual({ x: 0, y: 0, z: 30 });

    const vanished = syncDocumentFaceImages(
      withImage,
      { solidCount: 0 },
      [],
      makeAdapters({
        resolveFacePlaneStatus: () => ({
          ok: false,
          reason: 'missing',
          message: 'Face gone',
        }),
      }),
    );
    expect(vanished[0]?.placement.fixedPlacement).toBe(true);
  });

  it('frames Go to image camera and formats summary in mm and inches', () => {
    const doc = createDocument({ name: 'FormatDoc' });
    const img = sampleImage();
    const cam = computeLookAtImageCamera(
      createDefaultCamera(),
      img,
      { width: 1280, height: 720 },
      makeAdapters(),
    );
    expect(cam.zoom).toBe(1.75);
    expect(formatImagePlacementSummary(doc, img, 'mm')).toContain('96 dpi');
    expect(formatImagePlacementSummary(doc, { ...img, mmPerPixel: 0.5 }, 'in')).toContain(
      'Scaled size',
    );
  });
});

describe('imageScale math', () => {
  it('projects pixels <-> plane coords and computes mmPerPixel for mm and in', () => {
    const img = sampleImage({ mmPerPixel: 0.25 });
    const planePt = imagePixelToPlanePoint(img, { x: 600, y: 200 });
    const roundTrip = planePointToImagePixel(img, planePt);
    expect(roundTrip.pixel.x).toBe(600);
    expect(roundTrip.pixel.y).toBe(200);

    const p1 = { planeMm: { x: 0, y: 0 }, pixel: { x: 100, y: 200 } };
    const p2 = { planeMm: { x: 50, y: 0 }, pixel: { x: 300, y: 200 } };
    expect(computeScaleSpanPx(img, p1, p2)).toBeCloseTo(200, 6);
    const comp = computeTwoPointScale(img, p1, p2, 100);
    expect(comp).not.toBeNull();
    expect(comp?.mmPerPixel).toBeCloseTo(0.5, 6);
    expect(comp?.widthMm).toBeCloseTo(400, 6);
    expect(comp?.heightMm).toBeCloseTo(300, 6);
    if (comp) {
      expect(formatScaleRatioReadout(comp, 'mm')).toContain('1 px = 0.50 mm · span 200.0 px');
      expect(formatScaledImageSize(comp, 'mm')).toBe('Image size 400.0 × 300.0 mm');
      expect(formatScaleRatioReadout(comp, 'in')).toContain('in');
    }

    expect(computeTwoPointScale(img, p1, p1, 100)).toBeNull();
    expect(computeTwoPointScale(img, p1, p2, 0)).toBeNull();

    const cam = { ...createDefaultCamera(), pos: { x: 0, y: 0, z: 200 } };
    const hit = screenPointToImagePlane(
      img,
      { x: 640, y: 360 },
      cam,
      { width: 1280, height: 720 },
      () => ({ x: 10, y: -5 }),
    );
    expect(hit).toEqual({ x: 10, y: -5 });
  });
});

describe('project-images Outliner D3b actions & panels', () => {
  it('exposes Place, Opacity, Scale, Go to image and respects lock state', () => {
    const store = createDocumentStore(createDocument({ name: 'MenuDoc' }));
    const img = sampleImage({
      parentId: 'folder-img',
      locked: true,
      placement: { ...sampleImage().placement, fixedPlacement: true },
    });
    store.dispatch(addImageCommand(img, 'folder-img'));
    const doc = store.getDocument();

    const baseRows = buildOutlinerRows(doc, '') as unknown as OutlinerRow[];
    const rows = buildProjectImageOutlinerRows(
      doc,
      baseRows,
      '',
      { [img.id]: { status: 'ready' } },
      {
        onAddImage: vi.fn(),
        onStartRename: vi.fn(),
        onRequestRemove: vi.fn(),
        onPlaceImage: vi.fn(),
        onScaleImage: vi.fn(),
        onGoToImage: vi.fn(),
      },
    );
    const imgRow = rows.find((r) => r.id === img.id);
    expect(imgRow?.statusTag).toEqual({ text: 'Fixed placement', tone: 'warn' });
    const placeAct = imgRow?.menuActions?.find((a) => a.key === 'place');
    const opacityAct = imgRow?.menuActions?.find((a) => a.key === 'opacity');
    const scaleAct = imgRow?.menuActions?.find((a) => a.key === 'scale');
    const gotoAct = imgRow?.menuActions?.find((a) => a.key === 'goto');
    expect(placeAct?.disabled).toBe(true);
    expect(opacityAct?.disabled).toBe(true);
    expect(scaleAct?.disabled).toBe(true);
    expect(gotoAct?.disabled).toBeUndefined();
  });

  it('renders PlaceImagePanel and ScaleImagePanel controls and keyboard shortcuts', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    const doc = createDocument({ name: 'PanelDoc' });
    const img = sampleImage({
      placement: { ...sampleImage().placement, fixedPlacement: true },
    });
    const onSelectPlaneSource = vi.fn();
    const onChangeOpacity = vi.fn();
    const onChangeLocked = vi.fn();
    const onOpenField = vi.fn();
    const onApply = vi.fn();
    const onCancel = vi.fn();

    flushSync(() => {
      root.render(
        <PlaceImagePanel
          doc={doc}
          image={img}
          offsetPlanes={[]}
          selectedFaceLabel={null}
          pickingFace={false}
          displayUnit="mm"
          displayPrecision={0.1}
          editingFieldKey={null}
          editingBuffer=""
          canApply
          onSelectPlaneSource={onSelectPlaneSource}
          onStartPickFace={vi.fn()}
          onChangeOpacity={onChangeOpacity}
          onChangeLocked={onChangeLocked}
          onOpenField={onOpenField}
          onPadKey={vi.fn()}
          onPadNext={vi.fn()}
          onPadDone={vi.fn()}
          onApply={onApply}
          onCancel={onCancel}
        />,
      );
    });

    function byTestId(host: HTMLElement, id: string): HTMLElement {
      const found = Array.from(host.getElementsByTagName('*')).find(
        (el) => el instanceof HTMLElement && el.dataset.testid === id,
      );
      if (!(found instanceof HTMLElement)) {
        throw new Error(`Missing element with data-testid="${id}"`);
      }
      return found;
    }

    expect(byTestId(container, 'place-image-fixed-chip').textContent).toContain('Fixed placement');
    (byTestId(container, 'place-image-plane-xz') as HTMLButtonElement).click();
    expect(onSelectPlaneSource).toHaveBeenCalledWith({ kind: 'base', plane: 'XZ' });
    (byTestId(container, 'place-image-offset') as HTMLButtonElement).click();
    expect(onOpenField).toHaveBeenCalledWith(PLACE_IMAGE_OFFSET_KEY);
    (byTestId(container, 'place-image-lock-on') as HTMLButtonElement).click();
    expect(onChangeLocked).toHaveBeenCalledWith(true);

    const panel = byTestId(container, 'place-image-panel');
    panel.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(onApply).toHaveBeenCalledTimes(1);
    (byTestId(container, 'place-image-cancel') as HTMLButtonElement).click();
    expect(onCancel).toHaveBeenCalledTimes(1);

    const onScaleApply = vi.fn();
    const onScaleField = vi.fn();
    flushSync(() => {
      root.render(
        <ScaleImagePanel
          image={img}
          point1={{ planeMm: { x: 0, y: 0 }, pixel: { x: 100, y: 100 } }}
          point2={{ planeMm: { x: 50, y: 0 }, pixel: { x: 300, y: 100 } }}
          distanceMm={80}
          displayUnit="mm"
          displayPrecision={0.1}
          editingFieldKey={null}
          editingBuffer=""
          canApply
          onOpenField={onScaleField}
          onPadKey={vi.fn()}
          onPadNext={vi.fn()}
          onPadDone={vi.fn()}
          onApply={onScaleApply}
          onCancel={vi.fn()}
        />,
      );
    });
    expect(byTestId(container, 'scale-image-readout').textContent).toContain('1 px = 0.42 mm');
    (byTestId(container, 'scale-image-distance') as HTMLButtonElement).click();
    expect(onScaleField).toHaveBeenCalledWith(SCALE_IMAGE_DISTANCE_KEY);
    (byTestId(container, 'scale-image-apply') as HTMLButtonElement).click();
    expect(onScaleApply).toHaveBeenCalledTimes(1);

    flushSync(() => {
      root.unmount();
    });
    container.remove();
  });
});
