import { useCallback, useEffect } from 'react';

import { useSoundStore } from '@/stores/sound';
import { useSnackbar } from '@/contexts/snackbar';

/** Shared play/pause logic for the mixer and the mobile now-playing bar. */
export function usePlayToggle() {
  const isPlaying = useSoundStore(state => state.isPlaying);
  const toggle = useSoundStore(state => state.togglePlay);
  const pause = useSoundStore(state => state.pause);
  const noSelected = useSoundStore(state => state.noSelected());
  const locked = useSoundStore(state => state.locked);
  const showSnackbar = useSnackbar();

  const handleToggle = useCallback(() => {
    if (locked) return;

    if (noSelected) {
      showSnackbar('Add a soundscape, noise or a sound first.');
      return;
    }

    toggle();
  }, [locked, noSelected, showSnackbar, toggle]);

  useEffect(() => {
    if (isPlaying && noSelected) pause();
  }, [isPlaying, noSelected, pause]);

  return { handleToggle, isPlaying, noSelected };
}
