import { useEffect, useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { WebView } from 'react-native-webview';

import { embedUrl } from '../domain/embed';

interface Props {
  link?: string;
  screenshot?: string;
  online: boolean;
  /** How long to wait for the embed to finish loading before showing the screenshot. */
  timeoutMs?: number;
}

/** Online: official reel embed. Offline, unembeddable, errored or slow: the saved screenshot. */
export function ReelEmbed({ link, screenshot, online, timeoutMs = 8000 }: Props) {
  const uri = link ? embedUrl(link) : undefined;
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const useWeb = online && !!uri && !failed;

  useEffect(() => {
    if (!useWeb || loaded) return;
    const t = setTimeout(() => setFailed(true), timeoutMs);
    return () => clearTimeout(t);
  }, [useWeb, loaded, timeoutMs]);

  if (useWeb) {
    return (
      <View style={styles.box}>
        <WebView
          source={{ uri }}
          style={styles.fill}
          onLoadEnd={() => setLoaded(true)}
          onError={() => setFailed(true)}
          onHttpError={() => setFailed(true)}
          allowsInlineMediaPlayback
        />
      </View>
    );
  }
  if (screenshot) {
    return (
      <View style={styles.box}>
        <Image accessibilityLabel="Reel screenshot" source={{ uri: screenshot }} style={styles.fill} resizeMode="contain" />
      </View>
    );
  }
  return (
    <View style={[styles.box, styles.center]}>
      <Text>No screenshot saved</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { width: '100%', aspectRatio: 9 / 16, maxHeight: 480, backgroundColor: '#111', borderRadius: 12, overflow: 'hidden' },
  fill: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center', backgroundColor: '#eee' },
});
