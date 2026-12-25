import React, { forwardRef, useImperativeHandle, useRef } from 'react';
import { StyleSheet } from 'react-native';
import { WebView } from 'react-native-webview';
import { colors } from '@/theme/colors';
import { isFromSite } from '@/utils/webOrigin';
import type { CaptureFrameHandle, CaptureFrameProps } from './CaptureFrame.types';

/** The screenshot page inside the app. `CaptureFrame.web.tsx` is the browser version. */
const CaptureFrame = forwardRef<CaptureFrameHandle, CaptureFrameProps>(function CaptureFrame(
  { url, onMessage, onError },
  ref,
) {
  const view = useRef<WebView<object>>(null);
  const page = url.split('?')[0];

  useImperativeHandle(
    ref,
    () => ({
      send: (message) => view.current?.injectJavaScript(`window.obhijogReceive(${JSON.stringify(message)}); true;`),
    }),
    [],
  );

  return (
    <WebView<object>
      ref={view}
      source={{ uri: url }}
      style={styles.view}
      // Pictures pass through this view, so it may show only our own page.
      onShouldStartLoadWithRequest={(request) => request.url.split('?')[0] === page}
      setSupportMultipleWindows={false}
      allowFileAccess={false}
      geolocationEnabled={false}
      textZoom={100}
      onMessage={(event) => {
        if (isFromSite(event.nativeEvent.url, page)) onMessage(JSON.parse(event.nativeEvent.data));
      }}
      onError={onError}
      onHttpError={(event) => {
        if (event.nativeEvent.url.split('?')[0] === page) onError();
      }}
      onRenderProcessGone={onError}
      onContentProcessDidTerminate={onError}
    />
  );
});

export default CaptureFrame;

const styles = StyleSheet.create({ view: { flex: 1, backgroundColor: colors.background } });
