export interface ProbeResult {
  durationSec: number;
  width: number;
  height: number;
  fps: number;
}

/** Reads duration, size (rotation-aware) and frame rate via the local `rough-cut` module. */
export async function probeVideo(uri: string): Promise<ProbeResult> {
  // Loaded lazily so Jest never touches the native module.
  const RoughCut = (await import('../../modules/rough-cut/src')).default;
  return RoughCut.probe(uri);
}
