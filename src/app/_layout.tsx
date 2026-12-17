import { DarkTheme, DefaultTheme, ThemeProvider, useRouter } from 'expo-router';
import { ShareIntentProvider, useShareIntentContext } from 'expo-share-intent';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { useColorScheme } from 'react-native';

import { AnimatedSplashOverlay } from '@/components/animated-icon';
import AppTabs from '@/components/app-tabs';

SplashScreen.preventAutoHideAsync();

/** Opens the save flow whenever another app shares an image or link to us. */
function ShareIntentRedirect() {
  const router = useRouter();
  const { hasShareIntent } = useShareIntentContext();
  useEffect(() => {
    if (hasShareIntent) router.navigate('/save');
  }, [hasShareIntent, router]);
  return null;
}

export default function TabLayout() {
  const colorScheme = useColorScheme();
  return (
    <ShareIntentProvider>
      <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
        <AnimatedSplashOverlay />
        <ShareIntentRedirect />
        <AppTabs />
      </ThemeProvider>
    </ShareIntentProvider>
  );
}
