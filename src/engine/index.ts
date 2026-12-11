export { BookRig } from './BookRig';
export { BookScene, CAMERA_PRESETS, type CameraPresetConfig } from './BookScene';
export {
  PopupCutout,
  computeOpenBraceLength,
  computeStrutKinematics,
  findOpaqueStrutAnchor,
  type StrutKinematicsResult,
} from './PopupCutout';
export { SoundEngine } from './SoundEngine';
export {
  BOOK_METRICS,
  computePageSurfaceY,
  mapCutoutAnchorToPage,
  resolveAssetUrl,
  type BookManifest,
  type BookSceneOptions,
  type BookSceneState,
  type BookSheetEntry,
  type CameraPreset,
  type CoverEntry,
  type CutoutMeta,
  type HoveredCutoutInfo,
  type PageAnchorPoint,
  type PageTexturePaths,
  type SketchbookStageProps,
  type SpreadEntry,
  type SpreadMeta,
} from './types';
