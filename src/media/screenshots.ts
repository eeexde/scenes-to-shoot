import { newId } from '../domain/id';

export const SCREENSHOT_LONG_EDGE = 1440;

export interface ScreenshotDeps {
  newId: () => string;
  /** Re-encodes as JPEG, resized so the long edge is at most 1440; returns a cache file. */
  resizeToJpeg: (
    uri: string,
    resize?: { width: number } | { height: number },
  ) => Promise<{ uri: string; width: number; height: number }>;
  /** Copies a file into documentDirectory/screens/<name>; returns the new URI. */
  copyToScreens: (fromUri: string, name: string) => Promise<string>;
}

// Native modules load lazily so tests never touch them.
const defaultDeps: ScreenshotDeps = {
  newId,
  async resizeToJpeg(uri, resize) {
    const { manipulateAsync, SaveFormat } = await import('expo-image-manipulator');
    return manipulateAsync(uri, resize ? [{ resize }] : [], { compress: 0.85, format: SaveFormat.JPEG });
  },
  async copyToScreens(fromUri, name) {
    const { Directory, File, Paths } = await import('expo-file-system');
    const dir = new Directory(Paths.document, 'screens');
    dir.create({ idempotent: true, intermediates: true });
    const dest = new File(dir, name);
    new File(fromUri).copy(dest);
    return dest.uri;
  },
};

/** Copies a picked/shared image into app storage as a 1440px-long-edge JPEG; returns the local URI. */
export async function importScreenshot(uri: string, deps: ScreenshotDeps = defaultDeps): Promise<string> {
  // Probe size without resizing, then resize only if needed (never upscale).
  const probe = await deps.resizeToJpeg(uri);
  const needs = Math.max(probe.width, probe.height) > SCREENSHOT_LONG_EDGE;
  const resized = needs
    ? await deps.resizeToJpeg(
        uri,
        probe.width >= probe.height ? { width: SCREENSHOT_LONG_EDGE } : { height: SCREENSHOT_LONG_EDGE },
      )
    : probe;
  return deps.copyToScreens(resized.uri, `${deps.newId()}.jpg`);
}
