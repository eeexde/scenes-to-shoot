import { Link } from 'expo-router';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';

import type { Db } from '@/db/db';
import { listCards } from '@/db/cards';
import { LoadError } from '@/ui/LoadError';
import { useLoad } from '@/ui/useLoad';

const loadCards = (db: Db) => listCards(db);

export default function CardsTab() {
  const { data: cards, error, reload } = useLoad(loadCards);
  if (error) return <LoadError error={error} onRetry={reload} />;
  if (!cards) return <ActivityIndicator style={styles.pad} />;
  return (
    <View style={styles.flex}>
      <FlatList
        data={cards}
        keyExtractor={(c) => c.id}
        contentContainerStyle={styles.pad}
        ListEmptyComponent={<Text>No cards yet. Share a reel or screenshot to this app, or add one.</Text>}
        renderItem={({ item }) => (
          <Link href={{ pathname: '/card/[id]/edit', params: { id: item.id } }} asChild>
            <Pressable style={styles.row}>
              <Text style={styles.title}>{item.isDraft ? `${item.title} (draft)` : item.title}</Text>
              <Text>{`${item.lengthSec}s · ${item.tags.join(', ')}`}</Text>
            </Pressable>
          </Link>
        )}
      />
      <Link href="/save" asChild>
        <Pressable accessibilityRole="button" style={styles.fab}>
          <Text style={styles.fabText}>New card</Text>
        </Pressable>
      </Link>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  pad: { padding: 16, gap: 8 },
  row: { padding: 14, borderWidth: 1, borderColor: '#999', borderRadius: 8, gap: 4 },
  title: { fontWeight: '700', fontSize: 16 },
  fab: { margin: 16, padding: 14, borderRadius: 10, backgroundColor: '#208AEF', alignItems: 'center' },
  fabText: { color: '#fff', fontWeight: '700' },
});
