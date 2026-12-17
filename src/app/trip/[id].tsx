import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import type { Db } from '@/db/db';
import { listCards } from '@/db/cards';
import { clipsFor } from '@/db/clips';
import { getDb } from '@/db/instance';
import { listRecipes } from '@/db/recipes';
import { getTrip, saveTrip } from '@/db/trips';
import { newId } from '@/domain/id';
import { canMakeVideo, progress } from '@/domain/recipe';
import type { Clip, ShotCard, Slot, Trip, VideoRecipe } from '@/domain/types';
import { SlotList } from '@/ui/SlotList';
import { LoadError } from '@/ui/LoadError';
import { useLoad } from '@/ui/useLoad';

interface Loaded {
  trip: Trip | undefined;
  recipes: VideoRecipe[];
  cards: ShotCard[];
  clips: Record<string, Clip[]>;
}

export default function TripScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const isNew = id === 'new';
  const load = useCallback(async (db: Db): Promise<Loaded> => {
    const trip = isNew ? undefined : await getTrip(db, id);
    const recipes = await listRecipes(db);
    const cards = await listCards(db);
    const clips: Record<string, Clip[]> = {};
    if (trip) for (const rid of trip.recipeIds) clips[rid] = await clipsFor(db, trip.id, rid);
    return { trip, recipes, cards, clips };
  }, [id, isNew]);
  const { data, error, reload } = useLoad(load);

  if (error) return <LoadError error={error} onRetry={reload} />;
  if (!data) return <ActivityIndicator style={{ margin: 24 }} />;
  if (!isNew && !data.trip) return <Text style={{ margin: 24 }}>Trip not found.</Text>;
  return <TripEditor key={id} isNew={isNew} data={data} />;
}

function TripEditor({ isNew, data }: { isNew: boolean; data: Loaded }) {
  const router = useRouter();
  const [trip, setTrip] = useState<Trip>(() => data.trip ?? { id: newId(), name: '', recipeIds: [] });
  const [saving, setSaving] = useState(false);

  const recipeById = new Map(data.recipes.map((r) => [r.id, r]));
  const canSave = trip.name.trim().length > 0 && !saving;

  const persist = async (t: Trip) => {
    setSaving(true);
    try {
      await saveTrip(await getDb(), { ...t, name: t.name.trim() });
      if (isNew) router.replace({ pathname: '/trip/[id]', params: { id: t.id } });
    } catch (e) {
      Alert.alert('Could not save', String(e));
    } finally {
      setSaving(false);
    }
  };

  /** Recipe list edits persist at once on an existing trip; on a new trip they wait for Save. */
  const setRecipes = (recipeIds: string[]) => {
    const next = { ...trip, recipeIds };
    setTrip(next);
    if (!isNew && next.name.trim()) void persist(next);
  };

  const dateOrUndef = (v: string) => v.trim() || undefined;

  return (
    <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
      <Stack.Screen options={{ title: isNew ? 'New trip' : trip.name || 'Trip' }} />
      <Text style={styles.label}>Name</Text>
      <TextInput accessibilityLabel="Trip name" style={styles.input} value={trip.name} onChangeText={(name) => setTrip({ ...trip, name })} />
      <Text style={styles.label}>Start date (optional, YYYY-MM-DD)</Text>
      <TextInput accessibilityLabel="Start date" style={styles.input} value={trip.startDate ?? ''} onChangeText={(v) => setTrip({ ...trip, startDate: dateOrUndef(v) })} autoCapitalize="none" />
      <Text style={styles.label}>End date (optional, YYYY-MM-DD)</Text>
      <TextInput accessibilityLabel="End date" style={styles.input} value={trip.endDate ?? ''} onChangeText={(v) => setTrip({ ...trip, endDate: dateOrUndef(v) })} autoCapitalize="none" />
      <Pressable accessibilityRole="button" accessibilityLabel="Save trip" disabled={!canSave} onPress={() => persist(trip)} style={[styles.save, !canSave && styles.off]}>
        <Text style={styles.saveText}>Save</Text>
      </Pressable>

      <Text style={styles.heading}>Recipes</Text>
      {trip.recipeIds.map((rid) => {
        const recipe = recipeById.get(rid);
        if (!recipe) return null;
        const p = progress(recipe, data.clips[rid] ?? []);
        // Clips only exist on a saved trip; an empty recipe or no chosen clip has nothing to cut.
        const canMake = !isNew && canMakeVideo(recipe, data.clips[rid] ?? []);
        return (
          <View key={rid} style={styles.recipe}>
            <View style={styles.row}>
              <Text style={styles.recipeTitle}>{recipe.title}</Text>
              <Text accessibilityLabel={`${recipe.title} progress ${p.done} of ${p.total}`} style={styles.badge}>{`${p.done}/${p.total}`}</Text>
              <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${recipe.title}`} onPress={() => setRecipes(trip.recipeIds.filter((x) => x !== rid))} style={styles.btn}>
                <Text>✕</Text>
              </Pressable>
            </View>
            <SlotList
              recipe={recipe}
              cards={data.cards}
              clips={data.clips[rid] ?? []}
              onPressSlot={(s: Slot) =>
                router.push({ pathname: '/card/[id]', params: { id: s.cardId, tripId: trip.id, slotId: s.id } })
              }
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Make video for ${recipe.title}`}
              accessibilityState={{ disabled: !canMake }}
              disabled={!canMake}
              onPress={() => router.push({ pathname: '/recipe/[id]/make', params: { id: rid, tripId: trip.id } })}
              style={[styles.btn, !canMake && styles.off]}
            >
              <Text>Make video</Text>
            </Pressable>
          </View>
        );
      })}
      <Text style={styles.label}>Add a recipe</Text>
      {data.recipes.filter((r) => !trip.recipeIds.includes(r.id)).map((r) => (
        <Pressable key={r.id} accessibilityRole="button" accessibilityLabel={`Add ${r.title}`} onPress={() => setRecipes([...trip.recipeIds, r.id])} style={styles.btn}>
          <Text>+ {r.title}</Text>
        </Pressable>
      ))}
      {data.recipes.length === 0 && <Text>No recipes yet. Create one in the Recipes tab.</Text>}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 8 },
  label: { fontWeight: '600', marginTop: 8 },
  heading: { fontWeight: '700', fontSize: 18, marginTop: 16 },
  input: { borderWidth: 1, borderColor: '#999', borderRadius: 8, padding: 10 },
  save: { marginTop: 8, padding: 14, borderRadius: 10, backgroundColor: '#208AEF', alignItems: 'center' },
  off: { opacity: 0.4 },
  saveText: { color: '#fff', fontWeight: '700' },
  recipe: { gap: 8, marginTop: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  recipeTitle: { flex: 1, fontWeight: '700', fontSize: 16 },
  badge: { fontWeight: '700', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12, backgroundColor: '#cde' },
  btn: { padding: 10, borderWidth: 1, borderColor: '#999', borderRadius: 8 },
});
