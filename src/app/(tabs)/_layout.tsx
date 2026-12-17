import { Tabs } from 'expo-router/js-tabs';

export const unstable_settings = { initialRouteName: 'trips' };

export default function TabsLayout() {
  return (
    <Tabs>
      <Tabs.Screen name="index" options={{ href: null }} />
      <Tabs.Screen name="trips" options={{ title: 'Trips' }} />
      <Tabs.Screen name="recipes" options={{ title: 'Recipes' }} />
      <Tabs.Screen name="cards" options={{ title: 'Cards' }} />
    </Tabs>
  );
}
