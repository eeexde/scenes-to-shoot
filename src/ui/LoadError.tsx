import { Pressable, StyleSheet, Text, View } from 'react-native';

export function LoadError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  return (
    <View style={styles.wrap}>
      <Text style={styles.msg}>Could not load. {String(error)}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel="Retry" onPress={onRetry} style={styles.btn}>
        <Text style={styles.btnText}>Retry</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 24, gap: 12, alignItems: 'center' },
  msg: { textAlign: 'center' },
  btn: { paddingVertical: 10, paddingHorizontal: 20, borderRadius: 10, backgroundColor: '#208AEF' },
  btnText: { color: '#fff', fontWeight: '700' },
});
