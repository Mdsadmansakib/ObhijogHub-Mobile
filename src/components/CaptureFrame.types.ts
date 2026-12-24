export type LoadMessage = { type: 'load'; image?: string; text?: string; url?: string; shared?: boolean };

/** Messages from `backend/app/static/capture/studio.js`. */
export type CaptureMessage =
  | { type: 'ready' }
  | { type: 'pick' }
  | { type: 'done'; data: string; sourceUrl: string | null };

export type CaptureFrameProps = {
  url: string;
  onMessage: (message: CaptureMessage) => void;
  onError: () => void;
};

export type CaptureFrameHandle = { send: (message: LoadMessage) => void };
