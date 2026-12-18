import { useCallback, useMemo, useState } from 'react';
import type { NodeId } from '@3da/core';
import type { DepthMapBuffer, DepthMapSettings, PolygonMesh, ReliefMeshOptions } from '@3da/mesh';
import type { LoadedReliefImage } from './meshReliefImageIO';
import type { ReliefWoodMaterialId } from './meshReliefWood';
import type { MeshFeatureApi } from './meshSessionBridge';

export type MeshReliefFeatureOps = Pick<
  MeshFeatureApi<never>,
  'decodeImageFileToRgba' | 'computeDepthMapFromRgba' | 'buildReliefPolygonMesh'
>;

const INIT_SETTINGS: DepthMapSettings = {
  channel: 'luma',
  weightR: 0.2126,
  weightG: 0.7152,
  weightB: 0.0722,
  brightness: 0,
  contrast: 0,
  gamma: 1,
  invert: false,
  blurRadiusPx: 1,
  detailBoost: 0.15,
};

const INIT_MESH_OPTIONS: ReliefMeshOptions = {
  widthMm: 150,
  heightMm: 100,
  reliefDepthMm: 6,
  baseThicknessMm: 10,
  gridCols: 160,
  gridRows: 108,
  smoothPasses: 1,
  borderStyle: 'flat',
  borderWidthMm: 4,
};

function useReliefImageLoader(
  feature: MeshReliefFeatureOps | null,
  lockAspect: boolean,
  setImage: (img: LoadedReliefImage | null) => void,
  setMeshOptions: (fn: (cur: ReliefMeshOptions) => ReliefMeshOptions) => void,
  setBusy: (b: boolean) => void,
  setError: (e: string | null) => void,
  setStatusMessage: (s: string | null) => void,
  resetGenerated: () => void,
) {
  return useCallback(
    async (file: File) => {
      if (!feature) return;
      setBusy(true);
      setError(null);
      setStatusMessage(null);
      resetGenerated();
      try {
        const loaded = await feature.decodeImageFileToRgba(file, 420);
        setImage(loaded);
        if (lockAspect && loaded.naturalWidth > 0 && loaded.naturalHeight > 0) {
          const ratio = loaded.naturalWidth / loaded.naturalHeight;
          setMeshOptions((cur) => ({
            ...cur,
            heightMm: Number(Math.max(10, cur.widthMm / Math.max(0.1, ratio)).toFixed(1)),
            gridRows: Math.max(12, Math.round(cur.gridCols / Math.max(0.1, ratio))),
          }));
        }
        setStatusMessage(`Loaded ${loaded.fileName}`);
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : 'Failed to load image.');
      } finally {
        setBusy(false);
      }
    },
    [
      feature,
      lockAspect,
      resetGenerated,
      setBusy,
      setError,
      setImage,
      setMeshOptions,
      setStatusMessage,
    ],
  );
}

function useReliefDerivedBuffers(args: {
  readonly feature: MeshReliefFeatureOps | null;
  readonly image: LoadedReliefImage | null;
  readonly settings: DepthMapSettings;
  readonly activeTool: string | null;
  readonly livePreview: boolean;
  readonly meshOptions: ReliefMeshOptions;
}) {
  const { feature, image, settings, activeTool, livePreview, meshOptions } = args;
  const depth: DepthMapBuffer | null = useMemo(
    () =>
      image && feature
        ? feature.computeDepthMapFromRgba(image.rgba, image.width, image.height, settings)
        : null,
    [feature, image, settings],
  );
  const previewMesh: PolygonMesh | null = useMemo(() => {
    if (activeTool !== 'relief' || !livePreview || !depth || !feature) return null;
    return feature.buildReliefPolygonMesh(depth, {
      ...meshOptions,
      gridCols: Math.min(meshOptions.gridCols, 96),
      gridRows: Math.min(meshOptions.gridRows, 96),
    });
  }, [activeTool, depth, feature, livePreview, meshOptions]);
  return { depth, previewMesh };
}

export function useMeshReliefState(
  feature: MeshReliefFeatureOps | null,
  activeTool: string | null,
) {
  const [image, setImage] = useState<LoadedReliefImage | null>(null);
  const [settings, setSettings] = useState<DepthMapSettings>(INIT_SETTINGS);
  const [meshOptions, setMeshOptions] = useState<ReliefMeshOptions>(INIT_MESH_OPTIONS);
  const [lockAspect, setLockAspect] = useState(true);
  const [livePreview, setLivePreview] = useState(true);
  const [woodMaterial, setWoodMaterial] = useState<ReliefWoodMaterialId>('wood-soft');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [generatedBodyId, setGeneratedBodyId] = useState<NodeId | null>(null);
  const [generatedTriCount, setGeneratedTriCount] = useState<number | null>(null);

  const resetGenerated = useCallback(() => {
    setGeneratedBodyId(null);
    setGeneratedTriCount(null);
  }, []);

  const { depth, previewMesh } = useReliefDerivedBuffers({
    feature,
    image,
    settings,
    activeTool,
    livePreview,
    meshOptions,
  });

  const pickImageFile = useReliefImageLoader(
    feature,
    lockAspect,
    setImage,
    setMeshOptions,
    setBusy,
    setError,
    setStatusMessage,
    resetGenerated,
  );

  const updateSettings = useCallback(
    (patch: Partial<DepthMapSettings>) => {
      setSettings((cur) => ({ ...cur, ...patch }));
      resetGenerated();
    },
    [resetGenerated],
  );

  const updateMeshOptions = useCallback(
    (patch: Partial<ReliefMeshOptions>) => {
      setMeshOptions((cur) => ({ ...cur, ...patch }));
      resetGenerated();
    },
    [resetGenerated],
  );

  return {
    image,
    settings,
    meshOptions,
    lockAspect,
    setLockAspect,
    livePreview,
    setLivePreview,
    woodMaterial,
    setWoodMaterial,
    busy,
    error,
    setError,
    statusMessage,
    setStatusMessage,
    generatedBodyId,
    setGeneratedBodyId,
    generatedTriCount,
    setGeneratedTriCount,
    depth,
    previewMesh,
    pickImageFile,
    updateSettings,
    updateMeshOptions,
  };
}

export type MeshReliefStateSlice = ReturnType<typeof useMeshReliefState>;
