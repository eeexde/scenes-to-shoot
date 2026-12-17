import * as ImagePicker from 'expo-image-picker';
import { Stack, useRouter } from 'expo-router';
import { useShareIntentContext } from 'expo-share-intent';
import { useState } from 'react';
import { ActivityIndicator, Alert, Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { draftCard } from '@/ai/draftCard';
import { saveCard } from '@/db/cards';
import { getDb } from '@/db/instance';
import type { ShotCard } from '@/domain/types';
import { importScreenshot } from '@/media/screenshots';
import { MAX_SHOTS, useSaveFlow, type SaveFlowDeps } from '@/share/useSaveFlow';
import { CardForm } from '@/ui/CardForm';

const deps: SaveFlowDeps = {
  importScreenshot,
  draftCard,
  persistCard: async (c) => saveCard(await getDb(), c),
  async pickImages(limit) {
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: true,
      selectionLimit: limit,
    });
    return res.canceled ? [] : res.assets.map((a) => a.uri);
  },
  onError: (title, e) => Alert.alert(title, String(e)),
};

export default function SaveScreen() {
  const router = useRouter();
  const { hasShareIntent, shareIntent, resetShareIntent } = useShareIntentContext();
  const { phase, screenshots, link, setLink, caption, setCaption, card, pick, draft } = useSaveFlow({
    hasShareIntent,
    shareIntent,
    resetShareIntent,
    deps,
  });
  const [saving, setSaving] = useState(false);

  const onSave = async (c: ShotCard) => {
    setSaving(true);
    try {
      await saveCard(await getDb(), c);
      router.dismissTo('/');
    } catch (e) {
      Alert.alert('Could not save', String(e));
      setSaving(false);
    }
  };

  if (phase === 'drafting') {
    return (
      <View style={styles.center}>
        <Stack.Screen options={{ title: 'New card' }} />
        <ActivityIndicator size="large" />
        <Text style={styles.msg}>Drafting your card…</Text>
      </View>
    );
  }

  if (phase === 'edit' && card) {
    return (
      <>
        <Stack.Screen options={{ title: 'New card' }} />
        <CardForm initial={card} onSave={onSave} saving={saving} />
      </>
    );
  }

  const canDraft = screenshots.length > 0 || link.trim() || caption.trim();
  return (
    <ScrollView contentContainerStyle={styles.collect}>
      <Stack.Screen options={{ title: 'New card' }} />
      <ScrollView horizontal contentContainerStyle={styles.row}>
        {screenshots.map((u) => (
          <Image key={u} source={{ uri: u }} style={styles.shot} />
        ))}
      </ScrollView>
      <Pressable accessibilityRole="button" onPress={pick} disabled={screenshots.length >= MAX_SHOTS} style={styles.btn}>
        <Text>Add screenshots from gallery ({screenshots.length}/{MAX_SHOTS})</Text>
      </Pressable>
      <TextInput style={styles.input} placeholder="Link (optional)" autoCapitalize="none" value={link} onChangeText={setLink} />
      <TextInput style={[styles.input, styles.multi]} placeholder="Caption (optional)" multiline value={caption} onChangeText={setCaption} />
      <Pressable
        accessibilityRole="button"
        disabled={!canDraft}
        onPress={draft}
        style={[styles.btn, styles.primary, !canDraft && styles.off]}
      >
        <Text style={styles.primaryText}>Draft card</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 },
  msg: { fontSize: 16 },
  collect: { padding: 16, gap: 12 },
  row: { flexDirection: 'row', gap: 8 },
  shot: { width: 96, height: 128, borderRadius: 8 },
  btn: { padding: 12, borderWidth: 1, borderColor: '#999', borderRadius: 8, alignItems: 'center' },
  input: { borderWidth: 1, borderColor: '#999', borderRadius: 8, padding: 10 },
  multi: { minHeight: 72, textAlignVertical: 'top' },
  primary: { backgroundColor: '#208AEF', borderColor: '#208AEF' },
  primaryText: { color: '#fff', fontWeight: '700' },
  off: { opacity: 0.4 },
});
