import { Stack, useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Alert } from 'react-native';

import { listCards, saveCard } from '@/db/cards';
import type { Db } from '@/db/db';
import { getDb } from '@/db/instance';
import { saveRecipe } from '@/db/recipes';
import type { ShotCard, VideoRecipe } from '@/domain/types';
import { RecipeNewForm } from '@/ui/RecipeNewForm';
import { LoadError } from '@/ui/LoadError';
import { useLoad } from '@/ui/useLoad';

const loadCards = (db: Db) => listCards(db);

export default function NewRecipeScreen() {
  const router = useRouter();
  const { data: cards, error, reload } = useLoad(loadCards);
  const [saving, setSaving] = useState(false);

  const onSave = async (recipe: VideoRecipe, newCards: ShotCard[]) => {
    setSaving(true);
    try {
      const db = await getDb();
      for (const c of newCards) await saveCard(db, c);
      await saveRecipe(db, recipe);
      router.replace({ pathname: '/recipe/[id]', params: { id: recipe.id } });
    } catch (e) {
      Alert.alert('Could not save', String(e));
      setSaving(false);
    }
  };

  if (error) return <LoadError error={error} onRetry={reload} />;
  if (!cards) return <ActivityIndicator style={{ margin: 24 }} />;
  return (
    <>
      <Stack.Screen options={{ title: 'New recipe' }} />
      <RecipeNewForm cards={cards} onSave={onSave} saving={saving} />
    </>
  );
}
