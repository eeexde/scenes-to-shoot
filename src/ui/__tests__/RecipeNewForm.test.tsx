import { fireEvent, render, screen } from '@testing-library/react-native';

import type { ShotCard, VideoRecipe } from '../../domain/types';
import { RecipeNewForm } from '../RecipeNewForm';

const card = (id: string, lengthSec: number): ShotCard => ({
  id, title: `Card ${id}`, description: '', steps: [], lens: 'main', angle: '', move: '', light: 'any',
  lengthSec, tags: [], screenshots: [], isDraft: false, isStarter: false, createdAt: 1,
});

describe('RecipeNewForm', () => {
  it('template mode: 3 slots of 2,1,3 keep order and templateLink', async () => {
    const onSave = jest.fn();
    await render(<RecipeNewForm cards={[]} onSave={onSave} />);
    await fireEvent.press(screen.getByLabelText('From CapCut template'));
    await fireEvent.changeText(screen.getByLabelText('Recipe name'), 'Waterfall reel');
    await fireEvent.changeText(screen.getByLabelText('Template link'), 'https://capcut.com/t/abc');
    await fireEvent.changeText(screen.getByLabelText('Slot count'), '3');
    await fireEvent.changeText(screen.getByLabelText('Slot 1 length'), '2');
    await fireEvent.changeText(screen.getByLabelText('Slot 2 length'), '1');
    await fireEvent.changeText(screen.getByLabelText('Slot 3 length'), '3');
    await fireEvent.press(screen.getByLabelText('Save recipe'));

    expect(onSave).toHaveBeenCalledTimes(1);
    const [recipe, newCards] = onSave.mock.calls[0] as [VideoRecipe, ShotCard[]];
    expect(recipe.title).toBe('Waterfall reel');
    expect(recipe.templateLink).toBe('https://capcut.com/t/abc');
    expect(recipe.slots.map((s) => s.lengthSec)).toEqual([2, 1, 3]);
    expect(recipe.slots.map((s) => s.position)).toEqual([0, 1, 2]);
    expect(recipe.slots.every((s) => s.recipeId === recipe.id)).toBe(true);
    // No existing cards chosen, so each slot got a new blank draft card.
    expect(newCards).toHaveLength(3);
    expect(recipe.slots.map((s) => s.cardId)).toEqual(newCards.map((c) => c.id));
    expect(newCards.every((c) => c.isDraft)).toBe(true);
  });

  it('template mode can assign an existing card to a slot', async () => {
    const onSave = jest.fn();
    await render(<RecipeNewForm cards={[card('a', 4)]} onSave={onSave} />);
    await fireEvent.press(screen.getByLabelText('From CapCut template'));
    await fireEvent.changeText(screen.getByLabelText('Recipe name'), 'R');
    await fireEvent.changeText(screen.getByLabelText('Slot count'), '2');
    await fireEvent.press(screen.getByLabelText('Slot 2 use Card a'));
    await fireEvent.press(screen.getByLabelText('Save recipe'));
    const [recipe, newCards] = onSave.mock.calls[0] as [VideoRecipe, ShotCard[]];
    expect(recipe.slots[1].cardId).toBe('a');
    expect(newCards).toHaveLength(1);
  });

  it('from-cards mode: picks cards, defaults length, reorders with buttons', async () => {
    const onSave = jest.fn();
    await render(<RecipeNewForm cards={[card('a', 4), card('b', 6)]} onSave={onSave} />);
    await fireEvent.changeText(screen.getByLabelText('Recipe name'), 'Mix');
    await fireEvent.press(screen.getByLabelText('Add Card a'));
    await fireEvent.press(screen.getByLabelText('Add Card b'));
    await fireEvent.press(screen.getByLabelText('Move slot 2 up'));
    await fireEvent.press(screen.getByLabelText('Save recipe'));
    const [recipe, newCards] = onSave.mock.calls[0] as [VideoRecipe, ShotCard[]];
    expect(recipe.templateLink).toBeUndefined();
    expect(recipe.slots.map((s) => [s.cardId, s.lengthSec])).toEqual([['b', 6], ['a', 4]]);
    expect(newCards).toHaveLength(0);
  });

  it('disables save without a name or slots', async () => {
    await render(<RecipeNewForm cards={[card('a', 4)]} onSave={jest.fn()} />);
    expect(screen.getByLabelText('Save recipe')).toBeDisabled();
  });
});
