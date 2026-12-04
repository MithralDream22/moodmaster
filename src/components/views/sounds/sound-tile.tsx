import { memo } from 'react';
import { TbHeart, TbHeartFilled, TbLoader2 } from 'react-icons/tb/index';

import { Slider } from '@/components/slider';
import { useSoundStore } from '@/stores/sound';
import { useLoadingStore } from '@/stores/loading';
import { cn } from '@/helpers/styles';

import type { Sound } from '@/data/types';

import styles from './sound-tile.module.css';

export const SoundTile = memo(function SoundTile({
  icon,
  id,
  label,
  src,
}: Sound) {
  const sound = useSoundStore(state => state.sounds[id]);
  const select = useSoundStore(state => state.select);
  const unselect = useSoundStore(state => state.unselect);
  const play = useSoundStore(state => state.play);
  const setVolume = useSoundStore(state => state.setVolume);
  const toggleFavorite = useSoundStore(state => state.toggleFavorite);
  const locked = useSoundStore(state => state.locked);
  const isLoading = useLoadingStore(state => state.loaders[src]);

  if (!sound) return null;

  const toggle = () => {
    if (locked) return;
    if (sound.isSelected) {
      unselect(id);
    } else {
      select(id);
      play();
    }
  };

  const varied =
    sound.isOscillating || sound.drift > 0 || sound.gap > 0 || sound.wander > 0;

  return (
    <div className={cn(styles.tile, sound.isSelected && styles.selected)}>
      <button
        aria-label={`${sound.isSelected ? 'Remove' : 'Add'} ${label}`}
        aria-pressed={sound.isSelected}
        className={styles.main}
        type="button"
        onClick={toggle}
      >
        <span aria-hidden="true" className={styles.icon}>
          {isLoading ? <TbLoader2 className={styles.spin} /> : icon}
        </span>
        <span className={styles.label}>
          {label}
          {varied && (
            <span className={styles.varied} title="Has variation settings">
              {' '}
              ~
            </span>
          )}
        </span>
      </button>

      <button
        aria-label={`${sound.isFavorite ? 'Unfavorite' : 'Favorite'} ${label}`}
        aria-pressed={sound.isFavorite}
        className={cn(styles.favorite, sound.isFavorite && styles.favorited)}
        type="button"
        onClick={() => toggleFavorite(id)}
      >
        {sound.isFavorite ? <TbHeartFilled /> : <TbHeart />}
      </button>

      {sound.isSelected && (
        <div className={styles.volume}>
          <Slider
            ariaLabel={`${label} volume`}
            max={1}
            min={0}
            step={0.01}
            value={sound.volume}
            onChange={volume => setVolume(id, volume)}
          />
        </div>
      )}
    </div>
  );
});
