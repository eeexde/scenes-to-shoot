import { NativeModule, requireNativeModule } from 'expo';

import type { CutPlan } from '../../../src/domain/cutPlan';

export interface ProbeResult {
  durationSec: number;
  width: number;
  height: number;
  fps: number;
}

export interface ProgressEvent {
  /** 0..1 */
  fraction: number;
}

type RoughCutEvents = {
  onProgress: (e: ProgressEvent) => void;
};

declare class RoughCutNative extends NativeModule<RoughCutEvents> {
  probe(uri: string): Promise<ProbeResult>;
  /** Renders the plan with Media3 Transformer to `outPath`; resolves with its file:// URI. */
  render(plan: CutPlan, outPath: string): Promise<string>;
}

export default requireNativeModule<RoughCutNative>('RoughCut');
