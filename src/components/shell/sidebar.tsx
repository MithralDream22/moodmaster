import { useEffect, useRef } from 'react';
import { getAssetPath } from '@/helpers/path';
import {
  TbBookmark,
  TbClockHour4,
  TbLayoutGrid,
  TbLungs,
  TbMoonStars,
  TbNotes,
  TbSparkles,
  TbWaveSine,
  TbX,
} from 'react-icons/tb/index';

import { sounds as soundCatalog } from '@/data/sounds';
import { useSoundStore } from '@/stores/sound';
import { dispatch } from '@/lib/event';
import { OPEN_MODAL } from '@/constants/events';
import { getSoundscape } from '@/lib/audio/soundscape/definitions';
import { cn } from '@/helpers/styles';

import styles from './sidebar.module.css';

export type View = 'soundscapes' | 'noise' | 'sounds' | 'sleep-aid';

interface SidebarProps {
  /** Close the drawer (phones); no-op on larger screens */
  onClose?: () => void;
  onNavigate: (view: View, category?: string) => void;
  /** Drawer state on phones */
  open?: boolean;
  view: View;
}

const tools = [
  { icon: <TbBookmark />, label: 'Saved mixes', name: 'presets' },
  { icon: <TbClockHour4 />, label: 'Pomodoro', name: 'pomodoro' },
  { icon: <TbNotes />, label: 'Notepad', name: 'notepad' },
  { icon: <TbLungs />, label: 'Breathing', name: 'breathing' },
];

export function Sidebar({
  onClose,
  onNavigate: navigate,
  open = false,
  view,
}: SidebarProps) {
  const navRef = useRef<HTMLElement>(null);

  const onNavigate = (next: View, category?: string) => {
    navigate(next, category);
    onClose?.();
  };

  // Move focus into the drawer when it opens on a phone.
  useEffect(() => {
    if (open) navRef.current?.querySelector<HTMLElement>('button')?.focus();
  }, [open]);

  const soundscapeId = useSoundStore(state => state.soundscape.id);
  const noiseOn = useSoundStore(state => state.noise.isSelected);
  const sleepAidOn = useSoundStore(state => state.sleepAid.isSelected);
  const sounds = useSoundStore(state => state.sounds);

  const soundscape = getSoundscape(soundscapeId);
  const selectedByCategory = (id: string) =>
    soundCatalog.categories
      .find(category => category.id === id)
      ?.sounds.filter(sound => sounds[sound.id]?.isSelected).length ?? 0;
  const selectedSounds = Object.values(sounds).filter(s => s.isSelected).length;

  return (
    <nav
      aria-label="Main"
      className={cn(styles.sidebar, open && styles.open)}
      id="main-navigation"
      ref={navRef}
    >
      <div className={styles.brand}>
        <img alt="" height={26} src={getAssetPath('/logo.svg')} width={26} />
        <span>Moodmaster</span>
        <button
          aria-label="Close navigation"
          className={styles.close}
          type="button"
          onClick={onClose}
        >
          <TbX />
        </button>
      </div>

      <ul className={styles.primary}>
        <li>
          <button
            aria-current={view === 'soundscapes' ? 'page' : undefined}
            className={cn(styles.item, view === 'soundscapes' && styles.active)}
            type="button"
            onClick={() => onNavigate('soundscapes')}
          >
            <TbSparkles aria-hidden="true" />
            <span>Soundscapes</span>
            {soundscape && (
              <span
                aria-hidden="true"
                className={styles.orb}
                style={{
                  background: `conic-gradient(${soundscape.colors.join(',')}, ${soundscape.colors[0]})`,
                }}
                title={`${soundscape.label} is in your mix`}
              />
            )}
          </button>
        </li>
        <li>
          <button
            aria-current={view === 'noise' ? 'page' : undefined}
            className={cn(styles.item, view === 'noise' && styles.active)}
            type="button"
            onClick={() => onNavigate('noise')}
          >
            <TbWaveSine aria-hidden="true" />
            <span>Noise</span>
            {noiseOn && (
              <span
                aria-hidden="true"
                className={styles.dot}
                title="Noise is on"
              />
            )}
          </button>
        </li>
        <li>
          <button
            aria-current={view === 'sleep-aid' ? 'page' : undefined}
            className={cn(styles.item, view === 'sleep-aid' && styles.active)}
            type="button"
            onClick={() => onNavigate('sleep-aid')}
          >
            <TbMoonStars aria-hidden="true" />
            <span>Sleep aid</span>
            {sleepAidOn && (
              <span
                aria-hidden="true"
                className={styles.dot}
                title="Sleep aid is on"
              />
            )}
          </button>
        </li>
        <li>
          <button
            aria-current={view === 'sounds' ? 'page' : undefined}
            className={cn(styles.item, view === 'sounds' && styles.active)}
            type="button"
            onClick={() => onNavigate('sounds')}
          >
            <TbLayoutGrid aria-hidden="true" />
            <span>Sounds</span>
            {selectedSounds > 0 && (
              <span className={styles.count}>{selectedSounds}</span>
            )}
          </button>

          <ul className={styles.categories}>
            {soundCatalog.categories.map(category => {
              const count = selectedByCategory(category.id);

              return (
                <li key={category.id}>
                  <button
                    className={styles.category}
                    type="button"
                    onClick={() => onNavigate('sounds', category.id)}
                  >
                    <span>{category.title}</span>
                    {count > 0 && <span className={styles.count}>{count}</span>}
                  </button>
                </li>
              );
            })}
          </ul>
        </li>
      </ul>

      <div className={styles.toolsHeading}>Tools</div>
      <ul className={styles.tools}>
        {tools.map(tool => (
          <li key={tool.name}>
            <button
              className={styles.item}
              type="button"
              onClick={() => {
                onClose?.();
                dispatch(OPEN_MODAL, { name: tool.name });
              }}
            >
              {tool.icon}
              <span>{tool.label}</span>
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}
