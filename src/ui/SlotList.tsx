import { Pressable, StyleSheet, Text, View } from 'react-native';

import { progress, totalLength } from '../domain/recipe';
import type { Clip, ShotCard, Slot, VideoRecipe } from '../domain/types';

interface Props {
  recipe: VideoRecipe;
  cards: ShotCard[];
  /** Clips for this recipe (in a trip). Empty outside a trip. */
  clips: Clip[];
  onPressSlot?: (slot: Slot) => void;
}

export function SlotList({ recipe, cards, clips, onPressSlot }: Props) {
  const { missingSlotIds } = progress(recipe, clips);
  const missing = new Set(missingSlotIds);
  const titles = new Map(cards.map((c) => [c.id, c.title]));
  const n = recipe.slots.length;
  return (
    <View style={styles.wrap}>
      <Text style={styles.total}>{`${totalLength(recipe)}s · ${n} ${n === 1 ? 'shot' : 'shots'}`}</Text>
      {[...recipe.slots]
        .sort((a, b) => a.position - b.position)
        .map((s) => {
          const title = titles.get(s.cardId) ?? 'Missing card';
          const done = !missing.has(s.id);
          return (
            <Pressable
              key={s.id}
              accessibilityRole="button"
              accessibilityLabel={`${title}, ${s.lengthSec}s, ${done ? 'done' : 'to shoot'}`}
              onPress={() => onPressSlot?.(s)}
              style={styles.row}
            >
              <Text style={styles.check}>{done ? '✓' : '○'}</Text>
              <Text style={styles.title}>{title}</Text>
              <Text>{s.lengthSec}s</Text>
            </Pressable>
          );
        })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 8 },
  total: { fontWeight: '700', fontSize: 16 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderWidth: 1, borderColor: '#999', borderRadius: 8 },
  check: { width: 20, fontSize: 18 },
  title: { flex: 1 },
});
