import { fireEvent, render, screen } from '@testing-library/react-native';

import type { ShotCard } from '../../domain/types';
import { CardForm } from '../CardForm';

const base: ShotCard = {
  id: 'c1', title: 'Drone reveal', description: 'Rise over the ridge', steps: ['Fly up', 'Tilt down'],
  lens: 'main', angle: 'high', move: 'rise', light: 'golden', lengthSec: 4, tags: ['drone'],
  screenshots: ['file:///a.jpg'], isDraft: false, isStarter: false, createdAt: 1,
};

describe('CardForm', () => {
  it('renders draft fields', async () => {
    await render(<CardForm initial={base} onSave={jest.fn()} />);
    expect(screen.getByDisplayValue('Drone reveal')).toBeTruthy();
    expect(screen.getByDisplayValue('Rise over the ridge')).toBeTruthy();
    expect(screen.getByDisplayValue('Fly up')).toBeTruthy();
    expect(screen.getByDisplayValue('Tilt down')).toBeTruthy();
  });

  it('disables save while the title is empty', async () => {
    const onSave = jest.fn();
    await render(<CardForm initial={{ ...base, title: '' }} onSave={onSave} />);
    const save = screen.getByLabelText('Save card');
    expect(save).toBeDisabled();
    await fireEvent.press(save);
    expect(onSave).not.toHaveBeenCalled();
    await fireEvent.changeText(screen.getByLabelText('Title'), 'Hello');
    expect(screen.getByLabelText('Save card')).toBeEnabled();
  });

  it('adds, edits, reorders and removes steps, then saves', async () => {
    const onSave = jest.fn();
    await render(<CardForm initial={base} onSave={onSave} />);
    await fireEvent.press(screen.getByLabelText('Add step'));
    await fireEvent.changeText(screen.getByLabelText('Step 3'), 'Land');
    await fireEvent.press(screen.getByLabelText('Move step 3 up'));
    expect(screen.getByLabelText('Step 2').props.value).toBe('Land');
    await fireEvent.press(screen.getByLabelText('Remove step 1'));
    await fireEvent.press(screen.getByLabelText('Save card'));
    expect(onSave).toHaveBeenCalledTimes(1);
    const saved: ShotCard = onSave.mock.calls[0][0];
    expect(saved.steps).toEqual(['Land', 'Tilt down']);
    expect(saved.isDraft).toBe(false);
    expect(saved.title).toBe('Drone reveal');
  });

  it('keeps an untitled placeholder draft unsaveable until the user types a title', async () => {
    const onSave = jest.fn();
    await render(<CardForm initial={{ ...base, title: 'Untitled draft', isDraft: true }} onSave={onSave} />);
    expect(screen.getByLabelText('Save card')).toBeDisabled();
    await fireEvent.changeText(screen.getByLabelText('Title'), 'Real');
    await fireEvent.press(screen.getByLabelText('Save card'));
    expect(onSave.mock.calls[0][0]).toMatchObject({ id: 'c1', title: 'Real', isDraft: false });
  });
});
