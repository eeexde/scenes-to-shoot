import { newId } from '../id';

jest.mock('expo-crypto', () => ({ randomUUID: () => require('crypto').randomUUID() }));

describe('newId', () => {
  it('returns unique uuid strings', () => {
    const a = newId();
    expect(a).toMatch(/^[0-9a-f-]{36}$/);
    expect(newId()).not.toBe(a);
  });
});
