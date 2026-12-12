import { memo, useEffect, useRef } from 'react';

import { sounds as soundCatalog } from '@/data/sounds';
import { useSoundStore } from '@/stores/sound';
import { useSettingsStore } from '@/stores/settings';
import { useLoadingStore } from '@/stores/loading';
import { subscribe } from '@/lib/event';
import { FADE_OUT } from '@/constants/events';

import {
  fadeOutAll,
  getAudioGraph,
  hasAudioGraph,
  isAudioSupported,
  restoreFade,
  resumeAudio,
  setMasterVolume,
} from '@/lib/audio/context';
import { SampleVoice } from '@/lib/audio/sample-voice';
import { getNoiseVoice, getSoundscapePlayer } from '@/lib/audio/players';
import { prefersLightEngine } from '@/lib/audio/performance';
import { SleepTimerRunner } from './sleep-timer-runner';
import {
  onNotificationPause,
  startBackgroundPlayback,
  stopBackgroundPlayback,
} from '@/lib/native';
import { useMixSummary } from '@/components/mixer/summary';

/**
 * Headless playback layer. Every audible thing is driven from the store
 * here, independent of which view is on screen.
 */

const SamplePlayer = memo(function SamplePlayer({
  id,
  src,
}: {
  id: string;
  src: string;
}) {
  const sound = useSoundStore(state => state.sounds[id]);
  const isPlaying = useSoundStore(state => state.isPlaying);
  const setLoading = useLoadingStore(state => state.set);
  const voiceRef = useRef<SampleVoice | null>(null);

  const active = Boolean(sound?.isSelected && isPlaying);

  useEffect(() => {
    if (!sound) return;
    if (!active && !voiceRef.current) return;

    voiceRef.current ??= new SampleVoice(src, loading =>
      setLoading(src, loading),
    );

    const voice = voiceRef.current;

    voice.setVolume(sound.volume);
    voice.setVariation({
      drift: sound.drift ?? 0,
      gap: sound.gap ?? 0,
      swell: sound.isOscillating,
      wander: sound.wander ?? 0,
    });
  }, [active, sound, src, setLoading]);

  useEffect(() => {
    if (active) voiceRef.current?.play();
    else voiceRef.current?.pause();
  }, [active]);

  useEffect(() => () => voiceRef.current?.dispose(), []);

  return null;
});

function NoisePlayer() {
  const noise = useSoundStore(state => state.noise);
  const isPlaying = useSoundStore(state => state.isPlaying);
  const active = noise.isSelected && isPlaying;

  useEffect(() => {
    const voice = getNoiseVoice();
    voice.setParams(noise.params);
    voice.setVolume(noise.volume);
    voice.setSwell(noise.swell);
  }, [noise.params, noise.volume, noise.swell]);

  useEffect(() => {
    if (active) getNoiseVoice().play();
    else getNoiseVoice().pause();
  }, [active]);

  return null;
}

function SoundscapePlayer() {
  const soundscape = useSoundStore(state => state.soundscape);
  const isPlaying = useSoundStore(state => state.isPlaying);
  const quality = useSettingsStore(state => state.audioQuality);
  const active = Boolean(soundscape.id) && isPlaying;

  useEffect(() => {
    getSoundscapePlayer().setLight(prefersLightEngine(quality));
  }, [quality]);

  useEffect(() => {
    const player = getSoundscapePlayer();
    player.setVolume(soundscape.volume);
    player.setSettings(soundscape.settings);
  }, [soundscape.volume, soundscape.settings]);

  useEffect(() => {
    getSoundscapePlayer().setSoundscape(soundscape.id);
  }, [soundscape.id]);

  useEffect(() => {
    if (active) getSoundscapePlayer().play();
    else getSoundscapePlayer().pause();
  }, [active]);

  return null;
}

/** Android app: keep playing in the background while the mix plays. */
function NativePlayback() {
  const isPlaying = useSoundStore(state => state.isPlaying);
  const noSelected = useSoundStore(state => state.noSelected());
  const pause = useSoundStore(state => state.pause);
  const summary = useMixSummary();
  const active = isPlaying && !noSelected;

  useEffect(() => {
    if (active) startBackgroundPlayback(summary || 'Playing your mix');
    else stopBackgroundPlayback();
  }, [active, summary]);

  useEffect(() => onNotificationPause(pause), [pause]);

  return null;
}

export function AudioEngine() {
  const globalVolume = useSettingsStore(state => state.globalVolume);
  const lock = useSoundStore(state => state.lock);
  const unlock = useSoundStore(state => state.unlock);
  const pause = useSoundStore(state => state.pause);

  useEffect(() => setMasterVolume(globalVolume), [globalVolume]);

  // Unlock audio on the first interaction (required by iOS / autoplay rules).
  useEffect(() => {
    if (!isAudioSupported()) return;

    const unlockAudio = () => {
      getAudioGraph();
      void resumeAudio();
    };

    document.addEventListener('pointerdown', unlockAudio, { once: true });
    document.addEventListener('keydown', unlockAudio, { once: true });

    const onVisibility = () => {
      if (!document.hidden && hasAudioGraph()) {
        setTimeout(() => void resumeAudio(), 100);
      }
    };

    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      document.removeEventListener('pointerdown', unlockAudio);
      document.removeEventListener('keydown', unlockAudio);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  // Sleep timer: fade everything together, then pause.
  useEffect(
    () =>
      subscribe(FADE_OUT, (e: { duration: number }) => {
        lock();
        fadeOutAll(e.duration);

        setTimeout(() => {
          pause();
          unlock();
          setTimeout(restoreFade, 600);
        }, e.duration);
      }),
    [lock, unlock, pause],
  );

  return (
    <>
      {soundCatalog.categories.flatMap(category =>
        category.sounds.map(sound => (
          <SamplePlayer id={sound.id} key={sound.id} src={sound.src} />
        )),
      )}
      <NoisePlayer />
      <SoundscapePlayer />
      <SleepTimerRunner />
      <NativePlayback />
    </>
  );
}
