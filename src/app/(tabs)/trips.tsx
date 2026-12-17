import { Link } from 'expo-router';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';

import { listTrips } from '@/db/trips';
import { LoadError } from '@/ui/LoadError';
import { useLoad } from '@/ui/useLoad';

export default function TripsTab() {
  const { data: trips, error, reload } = useLoad(listTrips);
  if (error) return <LoadError error={error} onRetry={reload} />;
  if (!trips) return <ActivityIndicator style={styles.pad} />;
  return (
    <View style={styles.flex}>
      <FlatList
        data={trips}
        keyExtractor={(t) => t.id}
        contentContainerStyle={styles.pad}
        ListEmptyComponent={<Text>No trips yet.</Text>}
        renderItem={({ item }) => (
          <Link href={{ pathname: '/trip/[id]', params: { id: item.id } }} asChild>
            <Pressable style={styles.row}>
              <Text style={styles.title}>{item.name}</Text>
              <Text>{[item.startDate, item.endDate].filter(Boolean).join(' – ') || `${item.recipeIds.length} recipes`}</Text>
            </Pressable>
          </Link>
        )}
      />
      <Link href={{ pathname: '/trip/[id]', params: { id: 'new' } }} asChild>
        <Pressable accessibilityRole="button" style={styles.fab}>
          <Text style={styles.fabText}>New trip</Text>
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
