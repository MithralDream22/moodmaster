import { useCallback, useEffect, useRef, useState } from 'react';
import YouTube from 'react-youtube';
import { TbMoonStars, TbPlayerSkipForward, TbX } from 'react-icons/tb/index';

import { Slider } from '@/components/slider';
import { useSoundStore } from '@/stores/sound';
import { useSettingsStore } from '@/stores/settings';
import {
  useSleepAidLibrary,
  useSleepAidNowPlaying,
  type SleepAidVideo,
} from '@/stores/sleep-aid';
import { subscribe } from '@/lib/event';
import { FADE_OUT } from '@/constants/events';
import { randomStart } from '@/lib/youtube';

import styles from './sleep-aid-row.module.css';

/** The subset of the youtube-player API used here (all methods are async). */
interface Player {
  cueVideoById: (options: {
    startSeconds?: number;
    videoId: string;
  }) => Promise<void>;
  getDuration: () => Promise<number>;
  getIframe: () => Promise<HTMLIFrameElement>;
  loadVideoById: (options: {
    startSeconds?: number;
    videoId: string;
  }) => Promise<void>;
  pauseVideo: () => Promise<void>;
  playVideo: () => Promise<void>;
  seekTo: (seconds: number, allowSeekAhead: boolean) => Promise<void>;
  setVolume: (volume: number) => Promise<void>;
}

const STATE = { ENDED: 0, PLAYING: 1 } as const;
const FADE_IN_MS = 3000;
const FADE_OUT_MS = 900;

const PLAYER_OPTS = {
  height: '200',
  playerVars: {
    controls: 1,
    disablekb: 1,
    fs: 0,
    iv_load_policy: 3,
    playsinline: 1,
    rel: 0,
  },
  width: '100%',
} as const;

function pickVideo(videos: Array<SleepAidVideo>, exclude?: string | null) {
  const playable = videos.filter(v => !v.unavailable);
  const others = playable.filter(v => v.id !== exclude);
  const pool = others.length ? others : playable;
  return pool.length ? pool[Math.floor(Math.random() * pool.length)] : null;
}

export function SleepAidRow({ onOpen }: { onOpen: () => void }) {
  const consent = useSleepAidLibrary(state => state.consent);
  const setConsent = useSleepAidLibrary(state => state.setConsent);
  const setSleepAid = useSoundStore(state => state.setSleepAid);
  const volume = useSoundStore(state => state.sleepAid.volume);
  const locked = useSoundStore(state => state.locked);

  return (
    <div className={styles.row}>
      <div className={styles.header}>
        <span aria-hidden="true" className={styles.icon}>
          <TbMoonStars />
        </span>
        <button className={styles.name} type="button" onClick={onOpen}>
          Sleep aid
        </button>
        <span className={styles.kind}>YouTube</span>
        <button
          aria-label="Remove sleep aid"
          className={styles.remove}
          disabled={locked}
          type="button"
          onClick={() => setSleepAid({ isSelected: false })}
        >
          <TbX />
        </button>
      </div>

      {consent ? (
        <SleepAidPlayer />
      ) : (
        <div className={styles.consent}>
          <p>
            The sleep aid plays YouTube videos in an embedded player, which
            connects to YouTube and lets it collect data under its privacy
            policy.
          </p>
          <button type="button" onClick={() => setConsent(true)}>
            Allow YouTube
          </button>
        </div>
      )}

      <Slider
        ariaLabel="Sleep aid volume"
        max={1}
        min={0}
        step={0.01}
        value={volume}
        onChange={value => setSleepAid({ volume: value })}
      />
    </div>
  );
}

function SleepAidPlayer() {
  const isPlaying = useSoundStore(state => state.isPlaying);
  const volume = useSoundStore(state => state.sleepAid.volume);
  const globalVolume = useSettingsStore(state => state.globalVolume);

  const videos = useSleepAidLibrary(state => state.videos);
  const updateVideo = useSleepAidLibrary(state => state.updateVideo);
  const currentId = useSleepAidNowPlaying(state => state.currentId);
  const setCurrent = useSleepAidNowPlaying(state => state.setCurrent);
  const request = useSleepAidNowPlaying(state => state.request);

  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  const playerRef = useRef<Player | null>(null);
  const appliedVolume = useRef(0);
  const fadeTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const pendingSeek = useRef(false);
  const currentRef = useRef<string | null>(null);
  const activeRef = useRef(isPlaying);
  const targetRef = useRef(volume * globalVolume * 100);
  const videosRef = useRef(videos);

  activeRef.current = isPlaying;
  targetRef.current = volume * globalVolume * 100;
  videosRef.current = videos;

  /* ------------------------------------------------------------ volume */

  const fadeTo = useCallback((to: number, ms: number) => {
    const player = playerRef.current;
    if (fadeTimer.current) clearInterval(fadeTimer.current);
    if (!player) return Promise.resolve();

    return new Promise<void>(resolve => {
      const from = appliedVolume.current;
      const steps = Math.max(1, Math.round(ms / 100));
      let step = 0;

      fadeTimer.current = setInterval(() => {
        step++;
        const value = from + ((to - from) * step) / steps;
        appliedVolume.current = value;
        void player.setVolume(Math.round(value));

        if (step >= steps) {
          if (fadeTimer.current) clearInterval(fadeTimer.current);
          fadeTimer.current = null;
          resolve();
        }
      }, 100);
    });
  }, []);

  const silence = useCallback(() => {
    if (fadeTimer.current) clearInterval(fadeTimer.current);
    appliedVolume.current = 0;
    void playerRef.current?.setVolume(0);
  }, []);

  /* ------------------------------------------------------------ loading */

  const loadVideo = useCallback(
    (video: SleepAidVideo, autoplay: boolean) => {
      const player = playerRef.current;
      if (!player) return;

      silence();
      setError(null);
      currentRef.current = video.id;
      setCurrent(video.id);

      // Known length: start straight at a random point. Unknown: load from
      // the top (muted), learn the length, then jump to a random point.
      pendingSeek.current = !video.duration;
      const options = video.duration
        ? { startSeconds: randomStart(video.duration), videoId: video.id }
        : { videoId: video.id };

      if (autoplay) void player.loadVideoById(options);
      else void player.cueVideoById(options);
    },
    [setCurrent, silence],
  );

  const playNext = useCallback(
    (autoplay: boolean) => {
      const next = pickVideo(videosRef.current, currentRef.current);

      if (next) {
        loadVideo(next, autoplay);
      } else {
        setError(
          'None of your sleep aid videos can be played. Add another in Sleep aid.',
        );
      }
    },
    [loadVideo],
  );

  /* ------------------------------------------------------- player events */

  const onReady = (event: { target: Player }) => {
    playerRef.current = event.target;
    void event.target.setVolume(0);
    setReady(true);
  };

  const onStateChange = async (event: { data: number }) => {
    const player = playerRef.current;
    const id = currentRef.current;
    if (!player || !id) return;

    if (event.data === STATE.PLAYING) {
      if (pendingSeek.current) {
        const duration = await player.getDuration();

        if (duration > 0) {
          pendingSeek.current = false;
          updateVideo(id, { duration });
          await player.seekTo(randomStart(duration), true);
        }
      }

      // Pick up the real title for videos added without one.
      const known = videosRef.current.find(v => v.id === id);
      if (known && !known.author) {
        const iframe = await player.getIframe();
        if (iframe?.title && iframe.title !== 'YouTube video player') {
          updateVideo(id, { author: 'YouTube', title: iframe.title });
        }
      }

      if (!activeRef.current) {
        void player.pauseVideo();
        return;
      }

      void fadeTo(targetRef.current, FADE_IN_MS);
    }

    if (event.data === STATE.ENDED) {
      playNext(activeRef.current);
    }
  };

  const onError = () => {
    // 2: bad id, 5: HTML5 error, 100: removed/private, 101/150: not embeddable
    const id = currentRef.current;
    if (id) updateVideo(id, { unavailable: true });
    playNext(activeRef.current);
  };

  /* ------------------------------------------------------ mix lifecycle */

  // First video once the player is ready (or a specific one, if requested).
  useEffect(() => {
    if (!ready || currentRef.current) return;

    const pending = useSleepAidNowPlaying.getState().request;
    const requested = pending
      ? videosRef.current.find(v => v.id === pending.id && !v.unavailable)
      : null;

    if (pending) useSleepAidNowPlaying.setState({ request: null });

    if (requested) loadVideo(requested, activeRef.current);
    else playNext(activeRef.current);
  }, [ready, loadVideo, playNext]);

  // "Play now" from the Sleep aid view while the player is running.
  useEffect(() => {
    if (!ready || !request || !currentRef.current) return;

    const video = videosRef.current.find(v => v.id === request.id);
    useSleepAidNowPlaying.setState({ request: null });
    if (!video) return;

    void fadeTo(0, 600).then(() => loadVideo(video, activeRef.current));
  }, [ready, request, fadeTo, loadVideo]);

  // Follow the mix's play / pause.
  useEffect(() => {
    const player = playerRef.current;
    if (!ready || !player || !currentRef.current) return;

    if (isPlaying) {
      void player.playVideo();
    } else {
      void fadeTo(0, FADE_OUT_MS).then(() => {
        if (!activeRef.current) void player.pauseVideo();
      });
    }
  }, [isPlaying, ready, fadeTo]);

  // Volume changes while playing.
  useEffect(() => {
    if (!ready || !isPlaying || fadeTimer.current) return;
    appliedVolume.current = targetRef.current;
    void playerRef.current?.setVolume(Math.round(targetRef.current));
  }, [volume, globalVolume, ready, isPlaying]);

  // Sleep timer fades the sleep aid together with everything else.
  useEffect(
    () =>
      subscribe(FADE_OUT, (e: { duration: number }) => {
        void fadeTo(0, e.duration);
      }),
    [fadeTo],
  );

  // Stop everything when the layer is removed.
  useEffect(
    () => () => {
      if (fadeTimer.current) clearInterval(fadeTimer.current);
      setCurrent(null);
    },
    [setCurrent],
  );

  const current = videos.find(v => v.id === currentId);

  return (
    <>
      <div className={styles.player}>
        <YouTube
          iframeClassName={styles.iframe}
          opts={PLAYER_OPTS}
          onError={onError}
          onReady={onReady}
          onStateChange={onStateChange}
        />
      </div>

      <div className={styles.now}>
        <span className={styles.title}>
          {error ?? current?.title ?? 'Loading…'}
        </span>
        <button
          aria-label="Next video"
          className={styles.skip}
          disabled={!ready || videos.filter(v => !v.unavailable).length < 2}
          title="Next video"
          type="button"
          onClick={() =>
            void fadeTo(0, 600).then(() => playNext(activeRef.current))
          }
        >
          <TbPlayerSkipForward />
        </button>
      </div>
    </>
  );
}
