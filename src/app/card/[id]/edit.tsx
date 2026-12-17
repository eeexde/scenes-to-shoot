import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Text, View } from 'react-native';

import { getCard, saveCard } from '@/db/cards';
import { getDb } from '@/db/instance';
import type { ShotCard } from '@/domain/types';
import { CardForm } from '@/ui/CardForm';

export default function EditCardScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [card, setCard] = useState<ShotCard | null | undefined>();
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let live = true;
    getDb()
      .then((db) => getCard(db, id))
      .then((c) => live && setCard(c ?? null))
      .catch(() => live && setCard(null));
    return () => {
      live = false;
    };
  }, [id]);

  const onSave = async (c: ShotCard) => {
    setSaving(true);
    try {
      await saveCard(await getDb(), c);
      router.back();
    } catch (e) {
      Alert.alert('Could not save', String(e));
      setSaving(false);
    }
  };

  if (card === undefined) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator />
      </View>
    );
  }
  if (card === null) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <Text>Card not found.</Text>
      </View>
    );
  }
  return (
    <>
      <Stack.Screen options={{ title: 'Edit card' }} />
      <CardForm initial={card} onSave={onSave} saving={saving} />
    </>
  );
}
