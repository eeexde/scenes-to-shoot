import { act, renderHook, waitFor } from '@testing-library/react-native';

import { useLoad } from '../useLoad';

jest.mock('expo-router', () => ({
  useFocusEffect: (cb: () => void) => require('react').useEffect(cb, [cb]),
}));
jest.mock('../../db/instance', () => ({ getDb: () => Promise.resolve({}) }));

describe('useLoad', () => {
  it('exposes a loader error, stops loading, warns, and retry re-runs the loader', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const fn = jest.fn().mockRejectedValueOnce(new Error('boom')).mockResolvedValue('ok');
    const { result } = await renderHook(() => useLoad(fn));
    await waitFor(() => expect(result.current.error).toBeInstanceOf(Error));
    expect(result.current.data).toBeUndefined();
    expect(warn).toHaveBeenCalled();
    await act(async () => result.current.reload());
    await waitFor(() => expect(result.current.data).toBe('ok'));
    expect(result.current.error).toBeUndefined();
    expect(fn).toHaveBeenCalledTimes(2);
    warn.mockRestore();
  });
});
