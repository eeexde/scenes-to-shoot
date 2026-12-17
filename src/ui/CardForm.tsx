import { useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import type { Lens, Light, ShotCard } from '../domain/types';
import { UNTITLED_DRAFT } from '../domain/untitled';

const LENSES: { value: Lens; label: string }[] = [
  { value: 'ultrawide', label: '0.6x' },
  { value: 'main', label: '1x' },
  { value: 'tele', label: '3x' },
];
const LIGHTS: Light[] = ['golden', 'midday', 'blue', 'night', 'any'];

interface Props {
  initial: ShotCard;
  onSave: (card: ShotCard) => void;
  saving?: boolean;
}

export function CardForm({ initial, onSave, saving }: Props) {
  const [title, setTitle] = useState(initial.isDraft && initial.title === UNTITLED_DRAFT ? '' : initial.title);
  const [description, setDescription] = useState(initial.description);
  const [steps, setSteps] = useState(initial.steps);
  const [lens, setLens] = useState(initial.lens);
  const [light, setLight] = useState(initial.light);
  const [angle, setAngle] = useState(initial.angle);
  const [move, setMove] = useState(initial.move);
  const [lengthText, setLengthText] = useState(String(initial.lengthSec));
  const [tagsText, setTagsText] = useState(initial.tags.join(', '));

  const canSave = title.trim().length > 0 && !saving;

  const setStep = (i: number, v: string) => setSteps((s) => s.map((x, j) => (j === i ? v : x)));
  const moveStep = (i: number, d: -1 | 1) =>
    setSteps((s) => {
      const j = i + d;
      if (j < 0 || j >= s.length) return s;
      const n = [...s];
      [n[i], n[j]] = [n[j], n[i]];
      return n;
    });

  const save = () => {
    if (!canSave) return;
    const len = Number(lengthText);
    onSave({
      ...initial,
      title: title.trim(),
      description: description.trim(),
      steps: steps.map((s) => s.trim()).filter(Boolean),
      lens,
      light,
      angle: angle.trim(),
      move: move.trim(),
      lengthSec: Number.isFinite(len) && len > 0 ? len : initial.lengthSec,
      tags: tagsText.split(',').map((t) => t.trim()).filter(Boolean),
      isDraft: false,
    });
  };

  return (
    <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
      {initial.screenshots.length > 0 && (
        <ScrollView horizontal contentContainerStyle={styles.row}>
          {initial.screenshots.map((u) => (
            <Image key={u} source={{ uri: u }} style={styles.shot} />
          ))}
        </ScrollView>
      )}

      <Text style={styles.label}>Title</Text>
      <TextInput accessibilityLabel="Title" style={styles.input} value={title} onChangeText={setTitle} placeholder="Shot name" />

      <Text style={styles.label}>Description</Text>
      <TextInput accessibilityLabel="Description" style={[styles.input, styles.multi]} value={description} onChangeText={setDescription} multiline />

      <Text style={styles.label}>Steps</Text>
      {steps.map((s, i) => (
        <View key={i} style={styles.row}>
          <TextInput accessibilityLabel={`Step ${i + 1}`} style={[styles.input, styles.flex]} value={s} onChangeText={(v) => setStep(i, v)} />
          <Pressable accessibilityLabel={`Move step ${i + 1} up`} accessibilityRole="button" onPress={() => moveStep(i, -1)} style={styles.btn}>
            <Text>↑</Text>
          </Pressable>
          <Pressable accessibilityLabel={`Move step ${i + 1} down`} accessibilityRole="button" onPress={() => moveStep(i, 1)} style={styles.btn}>
            <Text>↓</Text>
          </Pressable>
          <Pressable accessibilityLabel={`Remove step ${i + 1}`} accessibilityRole="button" onPress={() => setSteps((x) => x.filter((_, j) => j !== i))} style={styles.btn}>
            <Text>✕</Text>
          </Pressable>
        </View>
      ))}
      <Pressable accessibilityLabel="Add step" accessibilityRole="button" onPress={() => setSteps((x) => [...x, ''])} style={styles.btn}>
        <Text>+ Add step</Text>
      </Pressable>

      <Text style={styles.label}>Lens</Text>
      <View style={styles.row}>
        {LENSES.map((l) => (
          <Pressable key={l.value} accessibilityRole="button" accessibilityLabel={`Lens ${l.label}`} accessibilityState={{ selected: lens === l.value }} onPress={() => setLens(l.value)} style={[styles.chip, lens === l.value && styles.chipOn]}>
            <Text>{l.label}</Text>
          </Pressable>
        ))}
      </View>

      <Text style={styles.label}>Light</Text>
      <View style={[styles.row, styles.wrap]}>
        {LIGHTS.map((l) => (
          <Pressable key={l} accessibilityRole="button" accessibilityLabel={`Light ${l}`} accessibilityState={{ selected: light === l }} onPress={() => setLight(l)} style={[styles.chip, light === l && styles.chipOn]}>
            <Text>{l}</Text>
          </Pressable>
        ))}
      </View>

      <Text style={styles.label}>Angle</Text>
      <TextInput accessibilityLabel="Angle" style={styles.input} value={angle} onChangeText={setAngle} />
      <Text style={styles.label}>Move</Text>
      <TextInput accessibilityLabel="Move" style={styles.input} value={move} onChangeText={setMove} />
      <Text style={styles.label}>Length (seconds)</Text>
      <TextInput accessibilityLabel="Length" style={styles.input} value={lengthText} onChangeText={setLengthText} keyboardType="decimal-pad" />
      <Text style={styles.label}>Tags (comma separated)</Text>
      <TextInput accessibilityLabel="Tags" style={styles.input} value={tagsText} onChangeText={setTagsText} autoCapitalize="none" />

      <Pressable accessibilityLabel="Save card" accessibilityRole="button" accessibilityState={{ disabled: !canSave }} disabled={!canSave} onPress={save} style={[styles.save, !canSave && styles.saveOff]}>
        <Text style={styles.saveText}>Save</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 8 },
  row: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  wrap: { flexWrap: 'wrap' },
  flex: { flex: 1 },
  shot: { width: 96, height: 128, borderRadius: 8 },
  label: { fontWeight: '600', marginTop: 8 },
  input: { borderWidth: 1, borderColor: '#999', borderRadius: 8, padding: 10 },
  multi: { minHeight: 72, textAlignVertical: 'top' },
  btn: { padding: 10, borderWidth: 1, borderColor: '#999', borderRadius: 8 },
  chip: { paddingVertical: 8, paddingHorizontal: 14, borderWidth: 1, borderColor: '#999', borderRadius: 16 },
  chipOn: { backgroundColor: '#cde' },
  save: { marginTop: 16, padding: 14, borderRadius: 10, backgroundColor: '#208AEF', alignItems: 'center' },
  saveOff: { opacity: 0.4 },
  saveText: { color: '#fff', fontWeight: '700' },
});
