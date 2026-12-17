import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, ToastAndroid, View } from 'react-native';
import {
  Camera,
  useCameraDevices,
  useCameraPermission,
  useMicrophonePermission,
  useVideoOutput,
  type Recorder,
} from 'react-native-vision-camera';

import { getCard } from '@/db/cards';
import type { Db } from '@/db/db';
import { lensLabel } from '@/domain/lens';
import { recordLimitSec } from '@/domain/recipe';
import type { Lens, ShotCard, Slot } from '@/domain/types';
import { discardCachedFile, keepClip, type KeptClip } from '@/media/clips';
import { pickLensConfig, toDeviceInfo } from '@/media/lensDevice';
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

const LENSES: Lens[] = ['ultrawide', 'main', 'tele'];

function Stage({ tripId, slotId, slot, card }: { tripId: string; slotId: string; slot: Slot; card: ShotCard | null }) {
  const router = useRouter();
  const limit = recordLimitSec(slot);
  const devices = useCameraDevices();
  const videoOutput = useVideoOutput({ enableAudio: true });
  const recorder = useRef<Recorder | undefined>(undefined);
  const stopping = useRef(false);
  const mounted = useRef(true);
  const stopTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const tick = useRef<ReturnType<typeof setInterval> | undefined>(undefined);
  const [phase, setPhase] = useState<Phase>('ready');
  const [elapsed, setElapsed] = useState(0);
  const [take, setTake] = useState<string | undefined>();
  const [failure, setFailure] = useState<string | undefined>();
  const [lens, setLens] = useState<Lens>(card?.lens ?? 'main');

  const lensConfig = useMemo(() => {
    try {
      return pickLensConfig(lens, devices.map(toDeviceInfo));
    } catch {
      return undefined;
    }
  }, [lens, devices]);
  const device = useMemo(
    () => devices.find((d) => d.id === lensConfig?.deviceId),
    [devices, lensConfig?.deviceId],
  );

  const clearTimers = () => {
    clearTimeout(stopTimer.current);
    clearInterval(tick.current);
  };

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      clearTimers();
      // Discard an in-flight take if the screen goes away mid-recording.
      recorder.current?.cancelRecording().catch(() => {});
    };
  }, []);

  const save = async (uri: string, source: 'camera' | 'gallery') => {
    setPhase('saving');
    try {
      notifyAlbum(await keepClip({ tripId, slotId, uri, source }));
      router.back();
    } catch (e) {
      console.warn('keepClip failed', e);
      if (!mounted.current) return;
      setFailure(String(e));
      setPhase(source === 'camera' ? 'review' : 'ready');
    }
  };

  const stop = () => {
    const r = recorder.current;
    if (!r || stopping.current) return;
    stopping.current = true;
    clearTimeout(stopTimer.current);
    r.stopRecording().catch((e) => console.warn('stopRecording failed', e));
  };

  const finish = (next: Phase, uri?: string, error?: unknown) => {
    clearTimers();
    recorder.current = undefined;
    stopping.current = false;
    if (!mounted.current) return;
    if (error) {
      console.warn('record failed', error);
      setFailure(String(error));
    }
    setTake(uri);
    setPhase(next);
  };

  const start = async () => {
    if (!device || recorder.current) return;
    setFailure(undefined);
    setElapsed(0);
    setPhase('recording');
    try {
      // maxDuration is a backstop; the exact auto-stop is the JS timer below.
      const r = await videoOutput.createRecorder({ maxDuration: limit + 1 });
      recorder.current = r;
      stopping.current = false;
      await r.startRecording(
        (filePath) => finish('review', filePath.startsWith('file://') ? filePath : `file://${filePath}`),
        (e) => finish('ready', undefined, e),
      );
      if (!mounted.current) return;
      const t0 = Date.now();
      tick.current = setInterval(() => setElapsed((Date.now() - t0) / 1000), 100);
      stopTimer.current = setTimeout(stop, limit * 1000);
    } catch (e) {
      finish('ready', undefined, e);
    }
  };

  const importFromGallery = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['videos'], allowsMultipleSelection: false });
    const asset = res.canceled ? undefined : res.assets[0];
    if (asset) await save(asset.uri, 'gallery');
  };

  const retake = () => {
    const discarded = take;
    if (discarded) {
      discardCachedFile(discarded).catch((e) => console.warn('Cleanup of discarded take failed', e));
    }
    setTake(undefined);
    setPhase('ready');
  };

  const shot = card?.screenshots[0];
  return (
    <View style={styles.fill}>
      <Stack.Screen options={{ title: card?.title ?? 'Record', headerShown: phase !== 'recording' }} />
      {device ? (
        <Camera
          style={styles.fill}
          device={device}
          outputs={[videoOutput]}
          zoom={lensConfig?.zoom}
          isActive={phase === 'ready' || phase === 'recording'}
          onError={(e) => setFailure(String(e))}
        />
      ) : (
        <Text style={styles.noCam}>No back camera found.</Text>
      )}
      {!!shot && <Image source={{ uri: shot }} style={styles.ref} contentFit="cover" accessibilityLabel="Reference" />}
      {phase === 'ready' && (
        <View style={styles.lensBar}>
          {LENSES.map((l) => (
            <Pressable
              key={l}
              accessibilityRole="button"
              accessibilityLabel={`Lens ${lensLabel(l)}`}
              accessibilityState={{ selected: lens === l }}
              style={[styles.lensBtn, lens === l && styles.lensOn]}
              onPress={() => setLens(l)}
            >
              <Text style={styles.btnText}>{lensLabel(l)}</Text>
            </Pressable>
          ))}
        </View>
      )}
      {lensConfig && !lensConfig.exact && phase === 'ready' && (
        <Text style={styles.lens}>{`Lens not available, using ${lensConfig.label}`}</Text>
      )}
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
          <Pressable accessibilityRole="button" accessibilityLabel="Stop recording" style={[styles.rec, styles.recOn]} onPress={stop} />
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

function notifyAlbum(kept: KeptClip) {
  if (!kept.albumSaved) ToastAndroid.show("Saved in app, but couldn't copy to gallery album", ToastAndroid.LONG);
}

export default function RecordScreen() {
  const { tripId, slotId } = useLocalSearchParams<{ tripId: string; slotId: string }>();
  const router = useRouter();
  const cam = useCameraPermission();
  const mic = useMicrophonePermission();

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

  if (error) return <LoadError error={error} onRetry={reload} />;
  if (data === undefined) return <ActivityIndicator style={{ margin: 24 }} />;
  if (data === null) return <Text style={{ margin: 24 }}>Slot not found.</Text>;

  if (!cam.hasPermission || !mic.hasPermission) {
    const importOnly = async () => {
      const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['videos'], allowsMultipleSelection: false });
      const asset = res.canceled ? undefined : res.assets[0];
      if (!asset) return;
      try {
        notifyAlbum(await keepClip({ tripId, slotId, uri: asset.uri, source: 'gallery' }));
        router.back();
      } catch (e) {
        console.warn('keepClip failed', e);
      }
    };
    return (
      <View style={styles.center}>
        <Text style={styles.msg}>Camera and microphone access are needed to record.</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Grant permissions"
          style={styles.btn}
          onPress={async () => {
            await cam.requestPermission();
            await mic.requestPermission();
          }}
        >
          <Text style={styles.btnText}>Grant permissions</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Import from gallery" style={styles.btn} onPress={importOnly}>
          <Text style={styles.btnText}>Import from gallery</Text>
        </Pressable>
      </View>
    );
  }

  return <Stage tripId={tripId} slotId={slotId} slot={data.slot} card={data.card} />;
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: '#000' },
  center: { flex: 1, padding: 24, gap: 12, alignItems: 'center', justifyContent: 'center' },
  msg: { textAlign: 'center' },
  ref: { position: 'absolute', top: 12, right: 12, width: 72, height: 112, borderRadius: 8, borderWidth: 2, borderColor: '#fff' },
  noCam: { color: '#fff', margin: 24 },
  lensBar: { position: 'absolute', top: 12, left: 12, flexDirection: 'row', gap: 6 },
  lensBtn: { paddingVertical: 6, paddingHorizontal: 10, borderRadius: 16, backgroundColor: '#0008' },
  lensOn: { backgroundColor: '#208AEF' },
  lens: { position: 'absolute', top: 52, left: 12, color: '#fff', backgroundColor: '#0008', padding: 4, borderRadius: 6, overflow: 'hidden' },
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
