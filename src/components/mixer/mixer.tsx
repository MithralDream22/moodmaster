import { useMemo } from 'react';
import { useHotkeys } from 'react-hotkeys-hook';
import {
  TbArrowBackUp,
  TbArrowsShuffle,
  TbDeviceFloppy,
  TbPlayerPauseFilled,
  TbPlayerPlayFilled,
  TbShare,
  TbTrash,
  TbVolume,
  TbX,
} from 'react-icons/tb/index';

import { Slider } from '@/components/slider';
import { StarterMixes } from '@/components/starter-mixes/starter-mixes';
import { NoiseRow, SampleRow, SoundscapeRow } from './rows';

import { sounds as soundCatalog } from '@/data/sounds';
import { useSoundStore } from '@/stores/sound';
import { useSettingsStore } from '@/stores/settings';
import { useSleepTimerStore } from '@/stores/sleep-timer';
import { dispatch } from '@/lib/event';
import { OPEN_MODAL, OPEN_PRESETS } from '@/constants/events';
import { cn } from '@/helpers/styles';
import { usePlayToggle } from './use-play-toggle';
import { useMixSummary } from './summary';

import type { View } from '@/components/shell/sidebar';

import styles from './mixer.module.css';

interface MixerProps {
  onClose: () => void;
  onNavigate: (view: View) => void;
}

export function Mixer({ onClose, onNavigate }: MixerProps) {
  const { handleToggle, isPlaying, noSelected } = usePlayToggle();
  const summary = useMixSummary();

  const sounds = useSoundStore(state => state.sounds);
  const soundscapeId = useSoundStore(state => state.soundscape.id);
  const noiseOn = useSoundStore(state => state.noise.isSelected);
  const hasHistory = useSoundStore(state => Boolean(state.history));
  const unselectAll = useSoundStore(state => state.unselectAll);
  const restoreHistory = useSoundStore(state => state.restoreHistory);
  const shuffle = useSoundStore(state => state.shuffle);
  const locked = useSoundStore(state => state.locked);

  const globalVolume = useSettingsStore(state => state.globalVolume);
  const setGlobalVolume = useSettingsStore(state => state.setGlobalVolume);
  const sleepTimerActive = useSleepTimerStore(state => state.active);

  useHotkeys(
    'shift+space',
    event => {
      event.preventDefault();
      handleToggle();
    },
    {},
    [handleToggle],
  );

  const selectedSounds = useMemo(
    () =>
      soundCatalog.categories
        .flatMap(category => category.sounds)
        .filter(sound => sounds[sound.id]?.isSelected),
    [sounds],
  );

  return (
    <div className={styles.mixer}>
      <div className={styles.header}>
        <button
          aria-label={isPlaying ? 'Pause' : 'Play'}
          aria-disabled={noSelected}
          className={cn(styles.play, noSelected && styles.disabled)}
          type="button"
          onClick={handleToggle}
        >
          {isPlaying ? <TbPlayerPauseFilled /> : <TbPlayerPlayFilled />}
        </button>

        <div className={styles.status}>
          <strong>
            {noSelected
              ? 'Your mix is empty'
              : isPlaying
                ? 'Playing'
                : 'Paused'}
          </strong>
          <span>{summary || 'Add layers from the left to begin.'}</span>
        </div>

        <button
          aria-label="Close mixer"
          className={styles.close}
          type="button"
          onClick={onClose}
        >
          <TbX />
        </button>
      </div>

      <div className={styles.master}>
        <TbVolume aria-hidden="true" />
        <Slider
          ariaLabel="Master volume"
          max={1}
          min={0}
          step={0.01}
          value={globalVolume}
          onChange={setGlobalVolume}
        />
        <span className={styles.percent}>{Math.round(globalVolume * 100)}</span>
      </div>

      <div className={styles.layers}>
        {soundscapeId && (
          <SoundscapeRow onOpen={() => onNavigate('soundscapes')} />
        )}
        {noiseOn && <NoiseRow onOpen={() => onNavigate('noise')} />}
        {selectedSounds.map(sound => (
          <SampleRow
            icon={sound.icon}
            id={sound.id}
            key={sound.id}
            label={sound.label}
            src={sound.src}
          />
        ))}

        {noSelected && (
          <div className={styles.empty}>
            <p>
              Start with a soundscape, add a noise colour underneath, then layer
              a few sounds on top. Everything you add shows up here.
            </p>
            <div className={styles.emptyActions}>
              <button
                className={styles.textButton}
                type="button"
                onClick={() => onNavigate('soundscapes')}
              >
                Browse soundscapes
              </button>
              <StarterMixes />
            </div>
            {hasHistory && (
              <button
                className={styles.textButton}
                type="button"
                onClick={restoreHistory}
              >
                <TbArrowBackUp aria-hidden="true" /> Restore the mix you cleared
              </button>
            )}
          </div>
        )}
      </div>

      <div className={styles.footer}>
        {sleepTimerActive && (
          <button
            className={styles.timer}
            type="button"
            onClick={() => dispatch(OPEN_MODAL, { name: 'sleepTimer' })}
          >
            Sleep timer is running
          </button>
        )}
        <div className={styles.footerActions}>
          <button
            disabled={noSelected || locked}
            title="Save this mix"
            type="button"
            onClick={() => dispatch(OPEN_PRESETS)}
          >
            <TbDeviceFloppy aria-hidden="true" />
            Save
          </button>
          <button
            disabled={noSelected}
            title="Copy a link to this mix"
            type="button"
            onClick={() => dispatch(OPEN_MODAL, { name: 'shareLink' })}
          >
            <TbShare aria-hidden="true" />
            Share
          </button>
          <button
            disabled={locked}
            title="Pick four random sounds"
            type="button"
            onClick={shuffle}
          >
            <TbArrowsShuffle aria-hidden="true" />
            Shuffle
          </button>
          <button
            disabled={noSelected || locked}
            title="Remove everything from the mix"
            type="button"
            onClick={() => unselectAll(true)}
          >
            <TbTrash aria-hidden="true" />
            Clear
          </button>
        </div>
      </div>
    </div>
  );
}
