export type Lens = 'ultrawide' | 'main' | 'tele';
export type Light = 'golden' | 'midday' | 'blue' | 'night' | 'any';
export type Platform = 'instagram' | 'tiktok' | 'youtube' | 'facebook' | 'other';

export interface ShotCard {
  id: string;
  title: string;
  description: string;
  steps: string[];
  lens: Lens;
  angle: string;
  move: string;
  light: Light;
  lengthSec: number;
  tags: string[];
  screenshots: string[];
  link?: string;
  platform?: Platform;
  creator?: string;
  isDraft: boolean;
  isStarter: boolean;
  createdAt: number;
}

export interface Slot {
  id: string;
  recipeId: string;
  position: number;
  cardId: string;
  lengthSec: number;
}

export interface VideoRecipe {
  id: string;
  title: string;
  templateLink?: string;
  slots: Slot[];
}

export interface Trip {
  id: string;
  name: string;
  startDate?: string;
  endDate?: string;
  recipeIds: string[];
}

export interface Clip {
  id: string;
  tripId: string;
  slotId: string;
  uri: string;
  durationSec: number;
  width: number;
  height: number;
  fps: number;
  source: 'camera' | 'gallery';
  chosen: boolean;
  albumAssetId?: string;
  createdAt: number;
}
