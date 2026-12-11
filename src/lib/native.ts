import { Capacitor, registerPlugin } from '@capacitor/core';

/**
 * Bridge to the Android app (Capacitor). In the browser and the installed
 * web app, everything here is a no-op.
 */

interface PlaybackPlugin {
  addListener: (
    event: 'pause',
    handler: () => void,
  ) => Promise<{ remove: () => Promise<void> }>;
  /** Start (or update) the background playback service and notification. */
  start: (options: { text: string }) => Promise<void>;
  stop: () => Promise<void>;
}

export const isNativeApp = () =>
  typeof window !== 'undefined' && Capacitor.isNativePlatform();

const Playback = registerPlugin<PlaybackPlugin>('Playback');

export function startBackgroundPlayback(text: string) {
  if (!isNativeApp()) return;
  Playback.start({ text }).catch(error =>
    console.error('Background playback failed', error),
  );
}

export function stopBackgroundPlayback() {
  if (!isNativeApp()) return;
  void Playback.stop();
}

/** The notification's Pause button. */
export function onNotificationPause(handler: () => void) {
  if (!isNativeApp()) return () => {};

  const subscription = Playback.addListener('pause', handler);

  return () => {
    void subscription.then(s => s.remove());
  };
}
