import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { newId } from '../domain/id';
import type { ShotCard, VideoRecipe } from '../domain/types';

type Mode = 'cards' | 'template';
/** cardId null means "create a blank card for this slot" (template mode only). */
interface DraftSlot { key: number; cardId: string | null; lengthText: string }

interface Props {
  cards: ShotCard[];
  /** Receives the recipe plus any blank cards that must be saved before it. */
  onSave: (recipe: VideoRecipe, newCards: ShotCard[]) => void;
  saving?: boolean;
}

const MAX_SLOTS = 30;
let keySeq = 0;

function blankCard(n: number, lengthSec: number): ShotCard {
  return {
    id: newId(), title: `Shot ${n}`, description: '', steps: [], lens: 'main', angle: '', move: '',
    light: 'any', lengthSec, tags: [], screenshots: [], isDraft: true, isStarter: false, createdAt: Date.now(),
  };
}

export function RecipeNewForm({ cards, onSave, saving }: Props) {
  const [mode, setMode] = useState<Mode>('cards');
  const [title, setTitle] = useState('');
  const [link, setLink] = useState('');
  const [countText, setCountText] = useState('');
  const [slots, setSlots] = useState<DraftSlot[]>([]);
  const byId = new Map(cards.map((c) => [c.id, c]));

  const lengths = slots.map((s) => Number(s.lengthText));
  const lengthsOk = lengths.every((n) => Number.isFinite(n) && n > 0);
  const canSave = title.trim().length > 0 && slots.length > 0 && lengthsOk && !saving;

  const switchMode = (m: Mode) => {
    setMode(m);
    setSlots([]);
    setCountText('');
  };

  const setCount = (text: string) => {
    setCountText(text);
    const n = Math.min(MAX_SLOTS, Math.max(0, Math.floor(Number(text)) || 0));
    setSlots((prev) =>
      Array.from({ length: n }, (_, i) => prev[i] ?? { key: keySeq++, cardId: null, lengthText: '2' }),
    );
  };

  const patch = (i: number, p: Partial<DraftSlot>) =>
    setSlots((s) => s.map((x, j) => (j === i ? { ...x, ...p } : x)));

  const move = (i: number, d: -1 | 1) =>
    setSlots((s) => {
      const j = i + d;
      if (j < 0 || j >= s.length) return s;
      const n = [...s];
      [n[i], n[j]] = [n[j], n[i]];
      return n;
    });

  const save = () => {
    if (!canSave) return;
    const recipeId = newId();
    const newCards: ShotCard[] = [];
    const out = slots.map((s, i) => {
      const lengthSec = Number(s.lengthText);
      let cardId = s.cardId;
      if (cardId === null) {
        const c = blankCard(i + 1, lengthSec);
        newCards.push(c);
        cardId = c.id;
      }
      return { id: newId(), recipeId, position: i, cardId, lengthSec };
    });
    const recipe: VideoRecipe = { id: recipeId, title: title.trim(), slots: out };
    if (mode === 'template' && link.trim()) recipe.templateLink = link.trim();
    onSave(recipe, newCards);
  };

  return (
    <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
      <View style={styles.row}>
        <Pressable accessibilityRole="button" accessibilityLabel="From cards" accessibilityState={{ selected: mode === 'cards' }} onPress={() => switchMode('cards')} style={[styles.chip, mode === 'cards' && styles.chipOn]}>
          <Text>From cards</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="From CapCut template" accessibilityState={{ selected: mode === 'template' }} onPress={() => switchMode('template')} style={[styles.chip, mode === 'template' && styles.chipOn]}>
          <Text>From CapCut template</Text>
        </Pressable>
      </View>

      <Text style={styles.label}>Name</Text>
      <TextInput accessibilityLabel="Recipe name" style={styles.input} value={title} onChangeText={setTitle} placeholder="Recipe name" />

      {mode === 'template' ? (
        <>
          <Text style={styles.label}>Template link</Text>
          <TextInput accessibilityLabel="Template link" style={styles.input} value={link} onChangeText={setLink} autoCapitalize="none" placeholder="https://..." />
          <Text style={styles.label}>Number of slots</Text>
          <TextInput accessibilityLabel="Slot count" style={styles.input} value={countText} onChangeText={setCount} keyboardType="number-pad" />
          {slots.map((s, i) => (
            <View key={s.key} style={styles.slot}>
              <View style={styles.row}>
                <Text style={styles.flex}>Slot {i + 1}</Text>
                <TextInput accessibilityLabel={`Slot ${i + 1} length`} style={[styles.input, styles.len]} value={s.lengthText} onChangeText={(v) => patch(i, { lengthText: v })} keyboardType="decimal-pad" />
                <Text>s</Text>
              </View>
              <ScrollView horizontal contentContainerStyle={styles.row}>
                <Pressable accessibilityRole="button" accessibilityLabel={`Slot ${i + 1} use new blank card`} accessibilityState={{ selected: s.cardId === null }} onPress={() => patch(i, { cardId: null })} style={[styles.chip, s.cardId === null && styles.chipOn]}>
                  <Text>New blank card</Text>
                </Pressable>
                {cards.map((c) => (
                  <Pressable key={c.id} accessibilityRole="button" accessibilityLabel={`Slot ${i + 1} use ${c.title}`} accessibilityState={{ selected: s.cardId === c.id }} onPress={() => patch(i, { cardId: c.id })} style={[styles.chip, s.cardId === c.id && styles.chipOn]}>
                    <Text>{c.title}</Text>
                  </Pressable>
                ))}
              </ScrollView>
            </View>
          ))}
        </>
      ) : (
        <>
          <Text style={styles.label}>Slots (order matters)</Text>
          {slots.map((s, i) => (
            <View key={s.key} style={[styles.row, styles.slot]}>
              <Text style={styles.flex}>{byId.get(s.cardId ?? '')?.title ?? 'Card'}</Text>
              <TextInput accessibilityLabel={`Slot ${i + 1} length`} style={[styles.input, styles.len]} value={s.lengthText} onChangeText={(v) => patch(i, { lengthText: v })} keyboardType="decimal-pad" />
              <Text>s</Text>
              <Pressable accessibilityRole="button" accessibilityLabel={`Move slot ${i + 1} up`} onPress={() => move(i, -1)} style={styles.btn}><Text>↑</Text></Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel={`Move slot ${i + 1} down`} onPress={() => move(i, 1)} style={styles.btn}><Text>↓</Text></Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel={`Remove slot ${i + 1}`} onPress={() => setSlots((x) => x.filter((_, j) => j !== i))} style={styles.btn}><Text>✕</Text></Pressable>
            </View>
          ))}
          <Text style={styles.label}>Add a card</Text>
          {cards.length === 0 && <Text>No cards yet. Save a card first.</Text>}
          {cards.map((c) => (
            <Pressable key={c.id} accessibilityRole="button" accessibilityLabel={`Add ${c.title}`} onPress={() => setSlots((x) => [...x, { key: keySeq++, cardId: c.id, lengthText: String(c.lengthSec) }])} style={styles.btn}>
              <Text>+ {c.title} ({c.lengthSec}s)</Text>
            </Pressable>
          ))}
        </>
      )}

      <Pressable accessibilityRole="button" accessibilityLabel="Save recipe" accessibilityState={{ disabled: !canSave }} disabled={!canSave} onPress={save} style={[styles.save, !canSave && styles.saveOff]}>
        <Text style={styles.saveText}>Save</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 8 },
  row: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  flex: { flex: 1 },
  label: { fontWeight: '600', marginTop: 8 },
  input: { borderWidth: 1, borderColor: '#999', borderRadius: 8, padding: 10 },
  len: { width: 64 },
  slot: { gap: 6, padding: 8, borderWidth: 1, borderColor: '#ccc', borderRadius: 8 },
  btn: { padding: 10, borderWidth: 1, borderColor: '#999', borderRadius: 8 },
  chip: { paddingVertical: 8, paddingHorizontal: 14, borderWidth: 1, borderColor: '#999', borderRadius: 16 },
  chipOn: { backgroundColor: '#cde' },
  save: { marginTop: 16, padding: 14, borderRadius: 10, backgroundColor: '#208AEF', alignItems: 'center' },
  saveOff: { opacity: 0.4 },
  saveText: { color: '#fff', fontWeight: '700' },
});
