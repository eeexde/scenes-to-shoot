import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { exportBackup, importBackup, InvalidBackupError, UnsupportedBackupError } from '@/backup/backup';
import { getDb } from '@/db/instance';

function describe(e: unknown): string {
  if (e instanceof UnsupportedBackupError || e instanceof InvalidBackupError) return e.message;
  return e instanceof Error ? e.message : String(e);
}

export default function Settings() {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string>();

  async function run(fn: () => Promise<string | undefined>) {
    setBusy(true);
    setMessage(undefined);
    try {
      setMessage(await fn());
    } catch (e) {
      setMessage(`Failed: ${describe(e)}`);
    } finally {
      setBusy(false);
    }
  }

  const doExport = () =>
    run(async () => {
      await exportBackup(await getDb());
      return 'Backup created.';
    });

  const doImport = () =>
    run(async () => {
      const DocumentPicker = await import('expo-document-picker');
      const res = await DocumentPicker.getDocumentAsync({
        type: ['application/zip', 'application/x-zip-compressed'],
        copyToCacheDirectory: true,
      });
      if (res.canceled) return undefined;
      const r = await importBackup(await getDb(), res.assets[0].uri);
      return `Imported ${r.cards} cards, ${r.recipes} recipes, ${r.trips} trips.`;
    });

  return (
    <View style={styles.pad}>
      <Text style={styles.title}>Backup</Text>
      <Text>Cards, recipes, trips and screenshots go into one zip. Video clips stay in your gallery.</Text>
      <Pressable accessibilityRole="button" disabled={busy} onPress={doExport} style={styles.btn}>
        <Text style={styles.btnText}>Export backup</Text>
      </Pressable>
      <Pressable accessibilityRole="button" disabled={busy} onPress={doImport} style={styles.btn}>
        <Text style={styles.btnText}>Import backup</Text>
      </Pressable>
      <Text>Importing adds new items, for a card that exists on both sides keeps the one created most recently (your current card wins on a tie; edits are not compared), and replaces recipes and trips that share an id.</Text>
      {busy && <ActivityIndicator />}
      {message && <Text accessibilityRole="alert">{message}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  pad: { padding: 16, gap: 12 },
  title: { fontWeight: '700', fontSize: 18 },
  btn: { padding: 14, borderRadius: 10, backgroundColor: '#208AEF', alignItems: 'center' },
  btnText: { color: '#fff', fontWeight: '700' },
});
