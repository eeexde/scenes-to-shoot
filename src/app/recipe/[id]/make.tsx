import { Stack, useLocalSearchParams } from 'expo-router';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { listCards } from '@/db/cards';
import { clipsFor } from '@/db/clips';
import type { Db } from '@/db/db';
import { getRecipe } from '@/db/recipes';
import { getTrip } from '@/db/trips';
import { buildCutPlan, lowFpsSlotIds, maxInPoint, type AudioMode } from '@/domain/cutPlan';
import { canMakeVideo, progress } from '@/domain/recipe';
import type { Clip, ShotCard, VideoRecipe } from '@/domain/types';
import { exportForCapcut } from '@/media/exportCapcut';
import { createRoughCutSession, type MadeVideo } from '@/media/roughCut';
import { LoadError } from '@/ui/LoadError';
import { useLoad } from '@/ui/useLoad';

const IN_POINT_STEP_SEC = 0.5;

interface Loaded {
  recipe: VideoRecipe | undefined;
  cards: ShotCard[];
  clips: Clip[];
  tripName: string;
}

export default function MakeVideoScreen() {
  const { id, tripId } = useLocalSearchParams<{ id: string; tripId: string }>();
  const load = useCallback(
    async (db: Db): Promise<Loaded> => ({
      recipe: await getRecipe(db, id),
      cards: await listCards(db),
      clips: await clipsFor(db, tripId, id),
      tripName: (await getTrip(db, tripId))?.name ?? 'Trip',
    }),
    [id, tripId],
  );
  const { data, error, reload } = useLoad(load);

  if (error) return <LoadError error={error} onRetry={reload} />;
  if (!data) return <ActivityIndicator style={{ margin: 24 }} />;
  if (!data.recipe) return <Text style={{ margin: 24 }}>Recipe not found.</Text>;
  return <MakeVideo recipe={data.recipe} cards={data.cards} clips={data.clips} tripName={data.tripName} />;
}

type Phase =
  | { kind: 'idle' }
  | { kind: 'rendering'; fraction: number }
  | { kind: 'done'; video: MadeVideo }
  | { kind: 'failed'; message: string };

function MakeVideo({ recipe, cards, clips, tripName }: { recipe: VideoRecipe; cards: ShotCard[]; clips: Clip[]; tripName: string }) {
  const [audio, setAudio] = useState<AudioMode>('original');
  const [music, setMusic] = useState<{ uri: string; name: string }>();
  const [inPoints, setInPoints] = useState<Record<string, number>>({});
  const [phase, setPhase] = useState<Phase>({ kind: 'idle' });
  const [exporting, setExporting] = useState(false);
  const [exportMsg, setExportMsg] = useState<string>();
  // Owns this screen's cache files (renders, music copy); all are removed when the screen closes.
  const [session] = useState(createRoughCutSession);
  useEffect(() => () => void session.cleanup(), [session]);

  const p = progress(recipe, clips);
  const chosen = new Map(clips.filter((c) => c.chosen).map((c) => [c.slotId, c]));
  const titles = new Map(cards.map((c) => [c.id, c.title]));
  const rendering = phase.kind === 'rendering';
  const canMake = canMakeVideo(recipe, clips) && !rendering && (audio === 'original' || !!music);

  const pickMusic = async () => {
    const DocumentPicker = await import('expo-document-picker');
    const res = await DocumentPicker.getDocumentAsync({ type: 'audio/*', copyToCacheDirectory: true });
    if (res.canceled) return;
    setMusic({ uri: res.assets[0].uri, name: res.assets[0].name });
    await session.setMusic(res.assets[0].uri);
  };

  const make = async () => {
    setPhase({ kind: 'rendering', fraction: 0 });
    try {
      const plan = buildCutPlan(recipe, clips, { audio, musicUri: music?.uri, inPoints });
      const video = await session.make(plan, (fraction) => setPhase({ kind: 'rendering', fraction }));
      setPhase({ kind: 'done', video });
    } catch (e) {
      setPhase({ kind: 'failed', message: e instanceof Error ? e.message : String(e) });
    }
  };

  const exportCapcut = async () => {
    setExporting(true);
    setExportMsg(undefined);
    try {
      const { exported, total } = await exportForCapcut(recipe, clips, tripName, titles);
      setExportMsg(`${exported} of ${total} shots exported`);
    } catch (e) {
      setExportMsg(`Export failed: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setExporting(false);
    }
  };

  const missing = p.missingSlotIds.length;
  const ordered = [...recipe.slots].sort((a, b) => a.position - b.position);
  const lowFps = lowFpsSlotIds(recipe, clips).map((sid) => {
    const n = ordered.findIndex((s) => s.id === sid) + 1;
    return `Shot ${n} is ${Math.round(chosen.get(sid)?.fps ?? 0)} fps; video may play slightly choppy.`;
  });
  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Stack.Screen options={{ title: `Make: ${recipe.title}` }} />

      <Text style={styles.heading}>Audio</Text>
      <View style={styles.row}>
        {(['original', 'music'] as const).map((mode) => (
          <Pressable
            key={mode}
            accessibilityRole="radio"
            accessibilityState={{ selected: audio === mode, disabled: rendering }}
            disabled={rendering}
            onPress={() => setAudio(mode)}
            style={[styles.chip, audio === mode && styles.chipOn]}
          >
            <Text style={audio === mode ? styles.chipOnText : undefined}>{mode === 'original' ? 'Original' : 'Music'}</Text>
          </Pressable>
        ))}
      </View>
      {audio === 'music' && (
        <Pressable accessibilityRole="button" accessibilityLabel="Pick music file" disabled={rendering} onPress={pickMusic} style={styles.btn}>
          <Text>{music ? `♪ ${music.name} (change)` : 'Pick a music file'}</Text>
        </Pressable>
      )}

      <Text style={styles.heading}>Shots</Text>
      {ordered.map((s) => {
        const title = titles.get(s.cardId) ?? 'Missing card';
        const clip = chosen.get(s.id);
        if (!clip) {
          return <Text key={s.id} style={styles.missing}>{`○ ${title}: not shot, skipped`}</Text>;
        }
        const max = maxInPoint(clip.durationSec, s.lengthSec);
        const at = Math.min(inPoints[s.id] ?? 0, max);
        const step = (delta: number) => {
          const next = Math.round(Math.min(max, Math.max(0, at + delta)) * 10) / 10;
          setInPoints({ ...inPoints, [s.id]: next });
        };
        return (
          <View key={s.id} style={styles.slot}>
            <Text style={styles.slotTitle}>{`✓ ${title} · ${s.lengthSec}s`}</Text>
            {max > 0 ? (
              <View style={styles.row}>
                <Pressable accessibilityRole="button" accessibilityLabel={`${title} start earlier`} disabled={rendering || at <= 0} onPress={() => step(-IN_POINT_STEP_SEC)} style={styles.stepBtn}>
                  <Text>−</Text>
                </Pressable>
                <Text accessibilityLabel={`${title} starts at ${at.toFixed(1)} seconds`}>{`Start ${at.toFixed(1)}s of ${max.toFixed(1)}s`}</Text>
                <Pressable accessibilityRole="button" accessibilityLabel={`${title} start later`} disabled={rendering || at >= max} onPress={() => step(IN_POINT_STEP_SEC)} style={styles.stepBtn}>
                  <Text>+</Text>
                </Pressable>
              </View>
            ) : (
              <Text style={styles.note}>{clip.durationSec < s.lengthSec ? `Clip is ${clip.durationSec.toFixed(1)}s, uses all of it` : 'Uses the whole clip'}</Text>
            )}
          </View>
        );
      })}

      {lowFps.map((msg) => (
        <Text key={msg} style={styles.warn}>{msg}</Text>
      ))}
      {missing > 0 && p.done > 0 && (
        <Text style={styles.warn}>{`${missing} of ${p.total} shots missing, make anyway?`}</Text>
      )}
      <Pressable accessibilityRole="button" accessibilityLabel="Make video" disabled={!canMake} onPress={make} style={[styles.make, !canMake && styles.off]}>
        <Text style={styles.makeText}>{missing > 0 ? 'Make anyway' : 'Make video'}</Text>
      </Pressable>
      {!canMakeVideo(recipe, clips) && <Text style={styles.note}>Shoot at least one shot first.</Text>}
      <Pressable accessibilityRole="button" accessibilityLabel="Export for CapCut" disabled={p.done === 0 || exporting || rendering} onPress={exportCapcut} style={[styles.btn, (p.done === 0 || exporting || rendering) && styles.off]}>
        <Text>{exporting ? 'Exporting…' : 'Export for CapCut'}</Text>
      </Pressable>
      {exportMsg && <Text style={styles.saved}>{exportMsg}</Text>}

      {phase.kind === 'rendering' && (
        <View accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(phase.fraction * 100) }} style={styles.barTrack}>
          <View style={[styles.barFill, { width: `${Math.round(phase.fraction * 100)}%` }]} />
        </View>
      )}
      {phase.kind === 'failed' && <Text style={styles.error}>{phase.message}</Text>}
      {phase.kind === 'done' && (
        <>
          <Preview uri={phase.video.uri} />
          <Text style={styles.saved}>
            {phase.video.albumError ? `Video made, but not saved to gallery: ${phase.video.albumError}. It is deleted when you leave this screen; allow gallery access and make it again.` : 'Saved to gallery'}
          </Text>
        </>
      )}
    </ScrollView>
  );
}

function Preview({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri, (pl) => {
    pl.loop = true;
  });
  return <VideoView player={player} style={styles.preview} contentFit="contain" nativeControls />;
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 10 },
  heading: { fontWeight: '700', fontSize: 16, marginTop: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  chip: { paddingVertical: 8, paddingHorizontal: 14, borderRadius: 16, borderWidth: 1, borderColor: '#999' },
  chipOn: { backgroundColor: '#208AEF', borderColor: '#208AEF' },
  chipOnText: { color: '#fff', fontWeight: '700' },
  btn: { padding: 10, borderWidth: 1, borderColor: '#999', borderRadius: 8 },
  slot: { gap: 4, paddingVertical: 4 },
  slotTitle: { fontWeight: '600' },
  stepBtn: { width: 40, height: 40, borderRadius: 20, borderWidth: 1, borderColor: '#999', alignItems: 'center', justifyContent: 'center' },
  missing: { opacity: 0.6 },
  note: { opacity: 0.7 },
  warn: { fontWeight: '600', color: '#b26a00' },
  make: { marginTop: 8, padding: 14, borderRadius: 10, backgroundColor: '#208AEF', alignItems: 'center' },
  off: { opacity: 0.4 },
  makeText: { color: '#fff', fontWeight: '700' },
  barTrack: { height: 10, borderRadius: 5, backgroundColor: '#ddd', overflow: 'hidden' },
  barFill: { height: 10, backgroundColor: '#208AEF' },
  error: { color: '#c00' },
  saved: { fontWeight: '700', textAlign: 'center' },
  preview: { width: '100%', aspectRatio: 9 / 16, backgroundColor: '#000' },
});
