import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback } from 'react';
import { ActivityIndicator, Linking, Pressable, ScrollView, StyleSheet, Text } from 'react-native';

import type { Db } from '@/db/db';
import { listCards } from '@/db/cards';
import { getRecipe } from '@/db/recipes';
import { SlotList } from '@/ui/SlotList';
import { LoadError } from '@/ui/LoadError';
import { useLoad } from '@/ui/useLoad';

export default function RecipeScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const load = useCallback(async (db: Db) => ({ recipe: await getRecipe(db, id), cards: await listCards(db) }), [id]);
  const { data, error, reload } = useLoad(load);

  if (error) return <LoadError error={error} onRetry={reload} />;
  if (!data) return <ActivityIndicator style={{ margin: 24 }} />;
  const { recipe, cards } = data;
  if (!recipe) return <Text style={{ margin: 24 }}>Recipe not found.</Text>;
  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Stack.Screen options={{ title: recipe.title }} />
      {recipe.templateLink ? (
        <Pressable accessibilityRole="link" onPress={() => Linking.openURL(recipe.templateLink as string)}>
          <Text style={styles.link}>Open CapCut template</Text>
        </Pressable>
      ) : null}
      <SlotList
        recipe={recipe}
        cards={cards}
        clips={[]}
        onPressSlot={(s) => router.push({ pathname: '/card/[id]/edit', params: { id: s.cardId } })}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12 },
  link: { color: '#208AEF', fontWeight: '600' },
});
