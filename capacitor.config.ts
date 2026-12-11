import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  android: {
    // Keep audio and timers running smoothly while in the background.
    backgroundColor: '#09090b',
  },
  appId: 'io.github.mithraldream22.moodmaster',
  appName: 'Moodmaster',
  server: {
    androidScheme: 'https',
    // The app's local files are served under this origin. YouTube's embedded
    // player (sleep aid) needs a real https origin to send as the referrer.
    hostname: 'mithraldream22.github.io',
  },
  webDir: 'dist',
};

export default config;
