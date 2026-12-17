import { useNetworkState } from 'expo-network';

/** True when the device has an internet connection. Unknown state is treated as offline. */
export function useOnline(): boolean {
  const state = useNetworkState();
  return state.isInternetReachable === true;
}
