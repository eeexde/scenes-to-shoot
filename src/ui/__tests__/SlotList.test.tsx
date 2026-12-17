import { fireEvent, render, screen } from '@testing-library/react-native';

import type { Clip, ShotCard, VideoRecipe } from '../../domain/types';
import { SlotList } from '../SlotList';

const slot = (i: number, len: number) => ({ id: `s${i}`, recipeId: 'r1', position: i, cardId: `c${i}`, lengthSec: len });
const recipe: VideoRecipe = { id: 'r1', title: 'Hike', slots: [slot(0, 5), slot(1, 5), slot(2, 5)] };
const cards: ShotCard[] = [0, 1, 2].map((i) => ({
  id: `c${i}`, title: `Card ${i}`, description: '', steps: [], lens: 'main', angle: '', move: '', light: 'any',
  lengthSec: 5, tags: [], screenshots: [], isDraft: false, isStarter: false, createdAt: 1,
}));
const clip = (slotId: string, chosen: boolean): Clip => ({
  id: `k${slotId}`, tripId: 't1', slotId, uri: 'file:///a.mp4', durationSec: 5, width: 1080, height: 1920,
  fps: 30, source: 'camera', chosen, createdAt: 1,
});

describe('SlotList', () => {
  it('shows total length, shot count and per-slot check state', async () => {
    await render(<SlotList recipe={recipe} cards={cards} clips={[clip('s0', true), clip('s1', false)]} />);
    expect(screen.getByText('15s · 3 shots')).toBeTruthy();
    expect(screen.getByLabelText('Card 0, 5s, done')).toBeTruthy();
    expect(screen.getByLabelText('Card 1, 5s, to shoot')).toBeTruthy();
    expect(screen.getByLabelText('Card 2, 5s, to shoot')).toBeTruthy();
  });

  it('reports the pressed slot', async () => {
    const onPressSlot = jest.fn();
    await render(<SlotList recipe={recipe} cards={cards} clips={[]} onPressSlot={onPressSlot} />);
    await fireEvent.press(screen.getByLabelText('Card 1, 5s, to shoot'));
    expect(onPressSlot).toHaveBeenCalledWith(recipe.slots[1]);
  });
});
