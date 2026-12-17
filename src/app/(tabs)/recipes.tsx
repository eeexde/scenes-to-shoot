import { Link } from 'expo-router';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';

import { listRecipes } from '@/db/recipes';
import { totalLength } from '@/domain/recipe';
import { LoadError } from '@/ui/LoadError';
import { useLoad } from '@/ui/useLoad';

export default function RecipesTab() {
  const { data: recipes, error, reload } = useLoad(listRecipes);
  if (error) return <LoadError error={error} onRetry={reload} />;
  if (!recipes) return <ActivityIndicator style={styles.pad} />;
  return (
    <View style={styles.flex}>
      <FlatList
        data={recipes}
        keyExtractor={(r) => r.id}
        contentContainerStyle={styles.pad}
        ListEmptyComponent={<Text>No recipes yet.</Text>}
        renderItem={({ item }) => (
          <Link href={{ pathname: '/recipe/[id]', params: { id: item.id } }} asChild>
            <Pressable style={styles.row}>
              <Text style={styles.title}>{item.title}</Text>
              <Text>{`${totalLength(item)}s · ${item.slots.length} shots`}</Text>
            </Pressable>
          </Link>
        )}
      />
      <Link href="/recipe/new" asChild>
        <Pressable accessibilityRole="button" style={styles.fab}>
          <Text style={styles.fabText}>New recipe</Text>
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
