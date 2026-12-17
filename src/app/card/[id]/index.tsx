import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback } from 'react';
import { ActivityIndicator, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { getCard } from '@/db/cards';
import type { Db } from '@/db/db';
import { lensLabel } from '@/domain/lens';
import { useOnline } from '@/net/useOnline';
import { LoadError } from '@/ui/LoadError';
import { ReelEmbed } from '@/ui/ReelEmbed';
import { useLoad } from '@/ui/useLoad';

export default function CardScreen() {
  const { id, tripId, slotId } = useLocalSearchParams<{ id: string; tripId?: string; slotId?: string }>();
  const router = useRouter();
  const online = useOnline();
  const load = useCallback(async (db: Db) => (await getCard(db, id)) ?? null, [id]);
  const { data: card, error, reload } = useLoad(load);

  if (error) return <LoadError error={error} onRetry={reload} />;
  if (card === undefined) return <ActivityIndicator style={{ margin: 24 }} />;
  if (card === null) return <Text style={{ margin: 24 }}>Card not found.</Text>;

  const fromSlot = !!tripId && !!slotId;
  const chips = [lensLabel(card.lens), card.light, `${card.lengthSec}s`];

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Stack.Screen options={{ title: card.title }} />
      <ReelEmbed link={card.link} screenshot={card.screenshots[0]} online={online} />
      <Text style={styles.title}>{card.title}</Text>
      {!!card.description && <Text>{card.description}</Text>}
      {card.steps.map((s, i) => (
        <Text key={i} style={styles.step}>{`${i + 1}. ${s}`}</Text>
      ))}
      <View style={styles.chips}>
        {chips.map((c) => (
          <Text key={c} style={styles.chip}>{c}</Text>
        ))}
      </View>
      {!!card.creator && <Text style={styles.credit}>{`Credit: ${card.creator}`}</Text>}
      {!!card.link && (
        <Pressable accessibilityRole="button" accessibilityLabel="Open in app" onPress={() => Linking.openURL(card.link!)} style={styles.btn}>
          <Text>Open in app</Text>
        </Pressable>
      )}
      <Pressable accessibilityRole="button" accessibilityLabel="Edit card" onPress={() => router.push({ pathname: '/card/[id]/edit', params: { id: card.id } })} style={styles.btn}>
        <Text>Edit</Text>
      </Pressable>
      {fromSlot && (
        <View style={styles.row}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Record"
            // The record route arrives in Task 8; drop the cast then.
            onPress={() => router.push({ pathname: '/record/[tripId]/[slotId]', params: { tripId, slotId } } as never)}
            style={[styles.btn, styles.primary]}
          >
            <Text style={styles.primaryText}>Record</Text>
          </Pressable>
          {/* v1: Done only returns to the trip; a slot becomes done when a clip is chosen. */}
          <Pressable accessibilityRole="button" accessibilityLabel="Done" onPress={() => router.back()} style={styles.btn}>
            <Text>Done</Text>
          </Pressable>
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 10 },
  title: { fontWeight: '700', fontSize: 20 },
  step: { paddingLeft: 4 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12, backgroundColor: '#cde', overflow: 'hidden' },
  credit: { fontStyle: 'italic' },
  row: { flexDirection: 'row', gap: 8 },
  btn: { padding: 12, borderWidth: 1, borderColor: '#999', borderRadius: 10, alignItems: 'center' },
  primary: { backgroundColor: '#208AEF', borderColor: '#208AEF', flex: 1 },
  primaryText: { color: '#fff', fontWeight: '700' },
});
