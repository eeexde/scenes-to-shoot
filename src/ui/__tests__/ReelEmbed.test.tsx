import { act, render, screen } from '@testing-library/react-native';

import { ReelEmbed } from '../ReelEmbed';

jest.mock('react-native-webview', () => {
  const { View } = require('react-native');
  return { WebView: (props: object) => <View testID="webview" {...props} /> };
});

const LINK = 'https://www.instagram.com/reel/Cabc123/';
const SHOT = 'file:///shot.png';

describe('ReelEmbed', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('shows the screenshot and no WebView when offline', async () => {
    await render(<ReelEmbed link={LINK} screenshot={SHOT} online={false} />);
    expect(screen.getByLabelText('Reel screenshot')).toBeTruthy();
    expect(screen.queryByTestId('webview')).toBeNull();
  });

  it('shows the WebView when online and the link is embeddable', async () => {
    await render(<ReelEmbed link={LINK} screenshot={SHOT} online />);
    expect(screen.getByTestId('webview').props.source).toEqual({ uri: 'https://www.instagram.com/reel/Cabc123/embed' });
    expect(screen.queryByLabelText('Reel screenshot')).toBeNull();
  });

  it('falls back to the screenshot when the link has no embed URL', async () => {
    await render(<ReelEmbed link="https://example.com/x" screenshot={SHOT} online />);
    expect(screen.getByLabelText('Reel screenshot')).toBeTruthy();
    expect(screen.queryByTestId('webview')).toBeNull();
  });

  it('falls back on WebView error', async () => {
    await render(<ReelEmbed link={LINK} screenshot={SHOT} online />);
    await act(async () => screen.getByTestId('webview').props.onError());
    expect(screen.getByLabelText('Reel screenshot')).toBeTruthy();
    expect(screen.queryByTestId('webview')).toBeNull();
  });

  it('falls back when not loaded within the timeout, but not after loading', async () => {
    await render(<ReelEmbed link={LINK} screenshot={SHOT} online timeoutMs={8000} />);
    await act(async () => { jest.advanceTimersByTime(7999); });
    expect(screen.getByTestId('webview')).toBeTruthy();
    await act(async () => { jest.advanceTimersByTime(1); });
    expect(screen.getByLabelText('Reel screenshot')).toBeTruthy();
    expect(screen.queryByTestId('webview')).toBeNull();
  });

  it('stays on the WebView once loaded', async () => {
    await render(<ReelEmbed link={LINK} screenshot={SHOT} online />);
    await act(async () => screen.getByTestId('webview').props.onLoadEnd());
    await act(async () => { jest.advanceTimersByTime(20000); });
    expect(screen.getByTestId('webview')).toBeTruthy();
  });

  it('shows a text placeholder when there is no screenshot', async () => {
    await render(<ReelEmbed online={false} />);
    expect(screen.getByText('No screenshot saved')).toBeTruthy();
  });
});
