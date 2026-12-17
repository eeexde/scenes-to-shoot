import { useEffect, useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { WebView } from 'react-native-webview';

import { allowEmbedNavigation, embedUrl } from '../domain/embed';

interface Props {
  link?: string;
  screenshot?: string;
  online: boolean;
  /** How long to wait for the embed to finish loading before showing the screenshot. */
  timeoutMs?: number;
}

/** Online: official reel embed. Offline, unembeddable, errored or slow: the saved screenshot. */
function EmbedInner({ link, screenshot, online, timeoutMs = 8000 }: Props) {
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
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
          onHttpError={() => setFailed(true)}
          originWhitelist={['https://*']}
          onShouldStartLoadWithRequest={(req) => allowEmbedNavigation(uri, req)}
          setSupportMultipleWindows={false}
          allowFileAccess={false}
          allowFileAccessFromFileURLs={false}
          allowUniversalAccessFromFileURLs={false}
          mixedContentMode="never"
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

export function ReelEmbed(props: Props) {
  // Keyed by link so failed/loaded state resets when the card changes.
  return <EmbedInner key={props.link} {...props} />;
}
