import React, { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import type { CaptureFrameHandle, CaptureFrameProps } from './CaptureFrame.types';

const CaptureFrame = forwardRef<CaptureFrameHandle, CaptureFrameProps>(function CaptureFrame(
  { url, onMessage, onError },
  ref,
) {
  const frame = useRef<HTMLIFrameElement>(null);

  useImperativeHandle(
    ref,
    () => ({ send: (message) => frame.current?.contentWindow?.postMessage(message, new URL(url).origin) }),
    [url],
  );

  useEffect(() => {
    const receive = (event: MessageEvent) => {
      if (event.source === frame.current?.contentWindow && event.origin === new URL(url).origin) onMessage(event.data);
    };
    window.addEventListener('message', receive);
    return () => window.removeEventListener('message', receive);
  }, [url, onMessage]);

  return <iframe ref={frame} src={url} title="ObhijogHub" onError={onError} style={{ flex: 1, border: 0, width: '100%' }} />;
});

export default CaptureFrame;
