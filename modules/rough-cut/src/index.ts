import { requireNativeModule } from 'expo';

export interface ProbeResult {
  durationSec: number;
  width: number;
  height: number;
  fps: number;
}

interface RoughCutNative {
  probe(uri: string): Promise<ProbeResult>;
}

export default requireNativeModule<RoughCutNative>('RoughCut');
