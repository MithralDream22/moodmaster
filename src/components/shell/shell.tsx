import { useCallback, useEffect, useState } from 'react';
import { TbSearch } from 'react-icons/tb/index';

import { Sidebar, type View } from './sidebar';
import { BottomNav } from './bottom-nav';
import { Mixer } from '@/components/mixer';
import { NowPlayingBar } from '@/components/mixer/now-playing-bar';
import { SoundscapesView } from '@/components/views/soundscapes';
import { NoiseView } from '@/components/views/noise';
import { SoundsView } from '@/components/views/sounds';
import { SleepAidView } from '@/components/views/sleep-aid';
import { Menu } from '@/components/toolbar/menu';

import { dispatch } from '@/lib/event';
import { OPEN_SOUND_SEARCH } from '@/constants/events';
import { cn } from '@/helpers/styles';

import styles from './shell.module.css';

const VIEWS: Record<View, { description: string; title: string }> = {
  noise: {
    description:
      'Procedural noise in any colour, shaped live. It never loops, so there is nothing to notice repeating.',
    title: 'Noise',
  },
  'sleep-aid': {
    description:
      'A calm voice in the background: audiobooks, readings or slow commentary from YouTube, starting somewhere in the middle.',
    title: 'Sleep aid',
  },
  sounds: {
    description:
      'Recorded ambience to layer on top. Click to add, click again to remove.',
    title: 'Sounds',
  },
  soundscapes: {
    description:
      'Generative music that keeps evolving and never repeats. It follows the time of day unless you tell it not to.',
    title: 'Soundscapes',
  },
};

const VIEW_KEY = 'moodist-view';

export function Shell() {
  const [view, setViewState] = useState<View>('soundscapes');
  const [category, setCategory] = useState<string | null>(null);
  const [mixerOpen, setMixerOpen] = useState(false);

  useEffect(() => {
    const saved = localStorage.getItem(VIEW_KEY);
    if (
      saved === 'noise' ||
      saved === 'sounds' ||
      saved === 'soundscapes' ||
      saved === 'sleep-aid'
    ) {
      setViewState(saved);
    }
  }, []);

  const setView = useCallback((next: View, categoryId?: string) => {
    setViewState(next);
    setCategory(categoryId ?? null);
    localStorage.setItem(VIEW_KEY, next);
    document.getElementById('main-content')?.scrollTo({ top: 0 });
  }, []);

  return (
    <div className={styles.shell}>
      <Sidebar view={view} onNavigate={setView} />

      <main className={styles.main}>
        <header className={styles.topbar}>
          <div className={styles.heading}>
            <h1>{VIEWS[view].title}</h1>
            <p>{VIEWS[view].description}</p>
          </div>

          <div className={styles.actions}>
            <button
              className={styles.search}
              type="button"
              onClick={() => dispatch(OPEN_SOUND_SEARCH)}
            >
              <TbSearch aria-hidden="true" />
              <span>Search sounds</span>
              <kbd>Ctrl K</kbd>
            </button>
            <Menu />
          </div>
        </header>

        <div className={styles.content} id="main-content">
          {view === 'soundscapes' && <SoundscapesView />}
          {view === 'noise' && <NoiseView />}
          {view === 'sounds' && <SoundsView focusCategory={category} />}
          {view === 'sleep-aid' && <SleepAidView />}
        </div>
      </main>

      <aside
        aria-label="Mixer"
        className={cn(styles.mixer, mixerOpen && styles.open)}
      >
        <Mixer onClose={() => setMixerOpen(false)} onNavigate={setView} />
      </aside>

      {mixerOpen && (
        <button
          aria-label="Close mixer"
          className={styles.scrim}
          type="button"
          onClick={() => setMixerOpen(false)}
        />
      )}

      <div className={styles.mobileDock}>
        <NowPlayingBar onOpen={() => setMixerOpen(true)} />
        <BottomNav view={view} onNavigate={setView} />
      </div>
    </div>
  );
}
