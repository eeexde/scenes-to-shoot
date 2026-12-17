import { CameraView, useCameraPermissions, useMicrophonePermissions } from 'expo-camera';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { getCard } from '@/db/cards';
import type { Db } from '@/db/db';
import { lensLabel } from '@/domain/lens';
import { recordLimitSec } from '@/domain/recipe';
import type { Slot } from '@/domain/types';
import { keepClip } from '@/media/clips';
import { LoadError } from '@/ui/LoadError';
import { useLoad } from '@/ui/useLoad';

type Phase = 'ready' | 'recording' | 'review' | 'saving';

const RING_DOTS = 24;

function CountdownRing({ elapsed, limit }: { elapsed: number; limit: number }) {
  const done = Math.min(RING_DOTS, Math.floor((elapsed / limit) * RING_DOTS));
  const left = Math.max(0, Math.ceil(limit - elapsed));
  return (
    <View style={styles.ring} accessibilityLabel={`${left} seconds left`}>
      {Array.from({ length: RING_DOTS }, (_, i) => {
        const a = (i / RING_DOTS) * 2 * Math.PI - Math.PI / 2;
        return (
          <View
            key={i}
            style={[styles.dot, { left: 36 + 32 * Math.cos(a), top: 36 + 32 * Math.sin(a) },
              i < done && styles.dotDone]}
          />
        );
      })}
      <Text style={styles.ringText}>{left}</Text>
    </View>
  );
}

export default function RecordScreen() {
  const { tripId, slotId } = useLocalSearchParams<{ tripId: string; slotId: string }>();
  const router = useRouter();
  const [camPerm, requestCam] = useCameraPermissions();
  const [micPerm, requestMic] = useMicrophonePermissions();
  const camera = useRef<CameraView>(null);
  const stopTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const tick = useRef<ReturnType<typeof setInterval> | undefined>(undefined);
  const [phase, setPhase] = useState<Phase>('ready');
  const [elapsed, setElapsed] = useState(0);
  const [take, setTake] = useState<string | undefined>();
  const [failure, setFailure] = useState<string | undefined>();

  const load = useCallback(async (db: Db) => {
    const slot = await db.get<{ id: string; recipe_id: string; position: number; card_id: string; length_sec: number }>(
      'SELECT * FROM slots WHERE id = ?', [slotId]);
    if (!slot) return null;
    const s: Slot = {
      id: slot.id, recipeId: slot.recipe_id, position: slot.position, cardId: slot.card_id,
      lengthSec: slot.length_sec,
    };
    const card = (await getCard(db, s.cardId)) ?? null;
    return { slot: s, card };
  }, [slotId]);
  const { data, error, reload } = useLoad(load);

  useEffect(() => () => {
    clearTimeout(stopTimer.current);
    clearInterval(tick.current);
  }, []);

  if (error) return <LoadError error={error} onRetry={reload} />;
  if (data === undefined) return <ActivityIndicator style={{ margin: 24 }} />;
  if (data === null) return <Text style={{ margin: 24 }}>Slot not found.</Text>;
  const { slot, card } = data;
  const limit = recordLimitSec(slot);

  if (!camPerm || !micPerm) return <ActivityIndicator style={{ margin: 24 }} />;
  const needPerm = !camPerm.granted || !micPerm.granted;

  const save = async (uri: string, source: 'camera' | 'gallery') => {
    setPhase('saving');
    try {
      await keepClip({ tripId, slotId, uri, source });
      router.back();
    } catch (e) {
      console.warn('keepClip failed', e);
      setFailure(String(e));
      setPhase(source === 'camera' ? 'review' : 'ready');
    }
  };

  const start = async () => {
    if (!camera.current) return;
    setFailure(undefined);
    setElapsed(0);
    setPhase('recording');
    const t0 = Date.now();
    tick.current = setInterval(() => setElapsed((Date.now() - t0) / 1000), 100);
    // expo-camera's maxDuration is whole seconds (Android truncates to an Int), so the exact
    // auto-stop is this timer; maxDuration is only a backstop rounded up.
    stopTimer.current = setTimeout(() => camera.current?.stopRecording(), limit * 1000);
    try {
      const res = await camera.current.recordAsync({ maxDuration: Math.ceil(limit) });
      setTake(res?.uri);
      setPhase(res?.uri ? 'review' : 'ready');
    } catch (e) {
      console.warn('record failed', e);
      setFailure(String(e));
      setPhase('ready');
    } finally {
      clearTimeout(stopTimer.current);
      clearInterval(tick.current);
    }
  };

  const importFromGallery = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['videos'], allowsMultipleSelection: false });
    const asset = res.canceled ? undefined : res.assets[0];
    if (asset) await save(asset.uri, 'gallery');
  };

  const retake = () => {
    setTake(undefined);
    setPhase('ready');
  };

  if (needPerm) {
    return (
      <View style={styles.center}>
        <Text style={styles.msg}>Camera and microphone access are needed to record.</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Grant permissions"
          style={styles.btn}
          onPress={async () => {
            await requestCam();
            await requestMic();
          }}
        >
          <Text style={styles.btnText}>Grant permissions</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Import from gallery" style={styles.btn} onPress={importFromGallery}>
          <Text style={styles.btnText}>Import from gallery</Text>
        </Pressable>
      </View>
    );
  }

  const shot = card?.screenshots[0];
  return (
    <View style={styles.fill}>
      <Stack.Screen options={{ title: card?.title ?? 'Record', headerShown: phase !== 'recording' }} />
      {/* TODO: expo-camera has no ultra-wide/tele lens selection on Android (selectedLens is
          iOS-only and zoom is clamped to >= 1x). Main lens only; the target lens is shown as a hint. */}
      <CameraView ref={camera} style={styles.fill} facing="back" mode="video" />
      {!!shot && <Image source={{ uri: shot }} style={styles.ref} contentFit="cover" accessibilityLabel="Reference" />}
      {card && <Text style={styles.lens}>{`Target lens ${lensLabel(card.lens)} (main lens only for now)`}</Text>}
      {phase === 'recording' && (
        <View style={styles.ringWrap}>
          <CountdownRing elapsed={elapsed} limit={limit} />
        </View>
      )}
      {!!failure && <Text style={styles.error}>{failure}</Text>}
      <View style={styles.bar}>
        {phase === 'ready' && (
          <>
            <Pressable accessibilityRole="button" accessibilityLabel="Import from gallery" style={styles.btn} onPress={importFromGallery}>
              <Text style={styles.btnText}>Import from gallery</Text>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="Start recording" style={styles.rec} onPress={start} />
          </>
        )}
        {phase === 'recording' && (
          <Pressable accessibilityRole="button" accessibilityLabel="Stop recording" style={[styles.rec, styles.recOn]} onPress={() => camera.current?.stopRecording()} />
        )}
        {phase === 'review' && (
          <>
            <Pressable accessibilityRole="button" accessibilityLabel="Retake" style={styles.btn} onPress={retake}>
              <Text style={styles.btnText}>Retake</Text>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="Keep" style={[styles.btn, styles.keep]} onPress={() => take && save(take, 'camera')}>
              <Text style={styles.btnText}>Keep</Text>
            </Pressable>
          </>
        )}
        {phase === 'saving' && <ActivityIndicator color="#fff" />}
      </View>
      {phase === 'review' && <Text style={styles.reviewNote}>{`Recorded up to ${limit}s. Keep this take?`}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: '#000' },
  center: { flex: 1, padding: 24, gap: 12, alignItems: 'center', justifyContent: 'center' },
  msg: { textAlign: 'center' },
  ref: { position: 'absolute', top: 12, right: 12, width: 72, height: 112, borderRadius: 8, borderWidth: 2, borderColor: '#fff' },
  lens: { position: 'absolute', top: 12, left: 12, color: '#fff', backgroundColor: '#0008', padding: 4, borderRadius: 6, overflow: 'hidden' },
  ringWrap: { position: 'absolute', top: 60, alignSelf: 'center' },
  ring: { width: 80, height: 80 },
  dot: { position: 'absolute', width: 8, height: 8, borderRadius: 4, backgroundColor: '#fff4' },
  dotDone: { backgroundColor: '#ff3b30' },
  ringText: { position: 'absolute', width: 80, textAlign: 'center', top: 26, color: '#fff', fontSize: 24, fontWeight: '700' },
  bar: { position: 'absolute', bottom: 32, left: 0, right: 0, flexDirection: 'row', justifyContent: 'space-around', alignItems: 'center' },
  rec: { width: 72, height: 72, borderRadius: 36, backgroundColor: '#fff', borderWidth: 4, borderColor: '#ff3b30' },
  recOn: { backgroundColor: '#ff3b30', borderColor: '#fff' },
  btn: { paddingVertical: 12, paddingHorizontal: 18, borderRadius: 10, backgroundColor: '#208AEF' },
  keep: { backgroundColor: '#1a9c4a' },
  btnText: { color: '#fff', fontWeight: '700' },
  error: { position: 'absolute', bottom: 120, alignSelf: 'center', color: '#fff', backgroundColor: '#c00a', padding: 6 },
  reviewNote: { position: 'absolute', bottom: 110, alignSelf: 'center', color: '#fff' },
});
