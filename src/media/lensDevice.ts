import { lensLabel } from '../domain/lens';
import type { Lens } from '../domain/types';

/** Physical lens types as named by react-native-vision-camera v5 (`CameraDevice.type`). */
export type PhysicalLens = 'ultra-wide-angle' | 'wide-angle' | 'telephoto';

/** The CameraDevice fields lens selection needs (see {@link toDeviceInfo} for the mapping). */
export interface DeviceInfo {
  id: string;
  position: 'back' | 'front' | 'external';
  physicalDevices: PhysicalLens[];
  minZoom: number;
  maxZoom: number;
  /** Zoom factor that shows the main (1x) lens. */
  neutralZoom: number;
}

export interface LensConfig {
  deviceId: string;
  zoom: number;
  label: string;
  exact: boolean;
}

const WANTED: Record<Lens, PhysicalLens> = {
  ultrawide: 'ultra-wide-angle',
  main: 'wide-angle',
  tele: 'telephoto',
};

const TELE_FACTOR = 3;

function zoomFor(lens: Lens, d: DeviceInfo): number {
  if (lens === 'ultrawide') return d.minZoom;
  if (lens === 'main') return d.neutralZoom;
  return Math.min(d.neutralZoom * TELE_FACTOR, d.maxZoom);
}

/**
 * Picks the camera device and zoom for a lens. Prefers a back multi-cam device (several physical
 * lenses) driven by zoom, then a back device that holds the wanted lens at its neutral zoom. When
 * the lens does not exist, falls back to the main lens with `exact: false`.
 */
export function pickLensConfig(lens: Lens, devices: DeviceInfo[]): LensConfig {
  const back = devices.filter((d) => d.position === 'back');
  if (back.length === 0) throw new Error('No back camera available');
  const wanted = WANTED[lens];
  const has = back.filter((d) => d.physicalDevices.includes(wanted));
  const multi = has
    .filter((d) => d.physicalDevices.length > 1)
    .sort((a, b) => b.physicalDevices.length - a.physicalDevices.length)[0];
  if (multi) {
    return { deviceId: multi.id, zoom: zoomFor(lens, multi), label: lensLabel(lens), exact: true };
  }
  const single = has[0];
  if (single) {
    return { deviceId: single.id, zoom: single.neutralZoom, label: lensLabel(lens), exact: true };
  }
  const main = pickLensConfig('main', back);
  return { ...main, label: lensLabel('main'), exact: lens === 'main' };
}

/** Structural subset of vision-camera's `CameraDevice`, so this file never imports native code. */
export interface CameraDeviceLike {
  id: string;
  position: string;
  minZoom: number;
  maxZoom: number;
  type: string;
  physicalDevices: { type: string }[];
}

const KNOWN: PhysicalLens[] = ['ultra-wide-angle', 'wide-angle', 'telephoto'];

/**
 * Maps a vision-camera device to {@link DeviceInfo}. On Android zoom is CameraX's zoom ratio where
 * 1.0 is the main lens, so neutralZoom is 1 clamped into the device's range. A device with no
 * physical sub-devices reports its own type.
 */
export function toDeviceInfo(d: CameraDeviceLike): DeviceInfo {
  const types = (d.physicalDevices.length > 0 ? d.physicalDevices.map((p) => p.type) : [d.type])
    .filter((t): t is PhysicalLens => (KNOWN as string[]).includes(t));
  return {
    id: d.id,
    position: d.position as DeviceInfo['position'],
    physicalDevices: types,
    minZoom: d.minZoom,
    maxZoom: d.maxZoom,
    neutralZoom: Math.min(Math.max(1, d.minZoom), d.maxZoom),
  };
}
