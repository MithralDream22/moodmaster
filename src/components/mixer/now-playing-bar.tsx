import {
  TbChevronUp,
  TbPlayerPauseFilled,
  TbPlayerPlayFilled,
} from 'react-icons/tb/index';

import { cn } from '@/helpers/styles';
import { usePlayToggle } from './use-play-toggle';
import { useMixSummary } from './summary';

import styles from './now-playing-bar.module.css';

/** Compact transport shown at the bottom when the mixer is a drawer. */
export function NowPlayingBar({ onOpen }: { onOpen: () => void }) {
  const { handleToggle, isPlaying, noSelected } = usePlayToggle();
  const summary = useMixSummary();

  return (
    <div className={styles.bar}>
      <button
        aria-label={isPlaying ? 'Pause' : 'Play'}
        className={cn(styles.play, noSelected && styles.disabled)}
        type="button"
        onClick={handleToggle}
      >
        {isPlaying ? <TbPlayerPauseFilled /> : <TbPlayerPlayFilled />}
      </button>
      <button className={styles.summary} type="button" onClick={onOpen}>
        <span className={styles.label}>
          {noSelected ? 'Nothing playing' : summary}
        </span>
        <span className={styles.open}>
          Mixer <TbChevronUp aria-hidden="true" />
        </span>
      </button>
    </div>
  );
}
