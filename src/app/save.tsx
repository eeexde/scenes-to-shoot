import * as ImagePicker from 'expo-image-picker';
import { Stack, useRouter } from 'expo-router';
import { useShareIntentContext } from 'expo-share-intent';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { draftCard } from '@/ai/draftCard';
import { saveCard } from '@/db/cards';
import { getDb } from '@/db/instance';
import type { ShotCard } from '@/domain/types';
import { importScreenshot } from '@/media/screenshots';
import { parseSharedText } from '@/share/parseShared';
import { CardForm } from '@/ui/CardForm';

const MAX_SHOTS = 3;

type Phase = 'collect' | 'drafting' | 'edit';

export default function SaveScreen() {
  const router = useRouter();
  const { hasShareIntent, shareIntent, resetShareIntent } = useShareIntentContext();
  const [phase, setPhase] = useState<Phase>('collect');
  const [screenshots, setScreenshots] = useState<string[]>([]);
  const [link, setLink] = useState('');
  const [caption, setCaption] = useState('');
  const [card, setCard] = useState<ShotCard>();
  const [saving, setSaving] = useState(false);
  const consumed = useRef(false);

  const runDraft = async (input: { screenshots: string[]; link?: string; caption?: string }) => {
    setPhase('drafting');
    setCard(await draftCard(input)); // always resolves (offline fallback inside)
    setPhase('edit');
  };

  // Consume an incoming share intent once: import images, parse text, then draft.
  useEffect(() => {
    if (!hasShareIntent || consumed.current) return;
    consumed.current = true;
    (async () => {
      setPhase('drafting');
      try {
        const files = (shareIntent.files ?? []).filter((f) => f.mimeType?.startsWith('image/')).slice(0, MAX_SHOTS);
        const shots: string[] = [];
        for (const f of files) shots.push(await importScreenshot(f.path));
        const parsed = parseSharedText(shareIntent.text ?? shareIntent.webUrl ?? '');
        setScreenshots(shots);
        setLink(parsed.link ?? '');
        setCaption(parsed.caption ?? '');
        resetShareIntent();
        await runDraft({ screenshots: shots, ...parsed });
      } catch (e) {
        Alert.alert('Could not read the shared item', String(e));
        resetShareIntent();
        setPhase('collect');
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasShareIntent]);

  const pick = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: true,
      selectionLimit: MAX_SHOTS - screenshots.length,
    });
    if (res.canceled) return;
    const added: string[] = [];
    for (const a of res.assets.slice(0, MAX_SHOTS - screenshots.length)) added.push(await importScreenshot(a.uri));
    setScreenshots((s) => [...s, ...added].slice(0, MAX_SHOTS));
  };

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
        onPress={() => runDraft({ screenshots, link: link.trim() || undefined, caption: caption.trim() || undefined })}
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
