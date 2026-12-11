import { useState, useEffect } from 'react';

import {
  Modal,
  ModalActions,
  ModalButton,
  ModalDescription,
  ModalHeader,
  ModalTitle,
} from '@/components/modal';

import { useSoundStore } from '@/stores/sound';
import { useSnackbar } from '@/contexts/snackbar';
import { useCloseListener } from '@/hooks/use-close-listener';
import { sounds } from '@/data/sounds';

import styles from './shared.module.css';

import { legacyNoiseLayer, type Layers } from '@/stores/sound';
import { getSoundscape } from '@/lib/audio/soundscape/definitions';
import { DEFAULT_SOUNDSCAPE_SETTINGS } from '@/lib/audio/soundscape/engine';
import { DEFAULT_NOISE_PARAMS, NOISE_PRESETS } from '@/lib/audio/noise/design';

function parseLayers(raw: string | null): Layers {
  if (!raw) return {};

  try {
    const parsed = JSON.parse(raw) as Layers;
    const layers: Layers = {};

    if (parsed.soundscape && getSoundscape(parsed.soundscape.id)) {
      layers.soundscape = {
        id: parsed.soundscape.id,
        settings: {
          ...DEFAULT_SOUNDSCAPE_SETTINGS,
          ...parsed.soundscape.settings,
        },
        volume: Number(parsed.soundscape.volume) || 0.6,
      };
    }

    if (parsed.sleepAid && typeof parsed.sleepAid === 'object') {
      layers.sleepAid = { volume: Number(parsed.sleepAid.volume) || 0.6 };
    }

    if (parsed.noise && typeof parsed.noise === 'object') {
      layers.noise = {
        params: { ...DEFAULT_NOISE_PARAMS, ...parsed.noise.params },
        preset: String(parsed.noise.preset ?? 'custom'),
        swell: Boolean(parsed.noise.swell),
        volume: Number(parsed.noise.volume) || 0.5,
      };
    }

    return layers;
  } catch {
    return {};
  }
}

export function SharedModal() {
  const override = useSoundStore(state => state.override);
  const showSnackbar = useSnackbar();

  const [isOpen, setIsOpen] = useState(false);
  const [sharedLayers, setSharedLayers] = useState<Layers>({});
  const [sharedSounds, setSharedSounds] = useState<
    Array<{
      id: string;
      label: string;
      volume: number;
    }>
  >([]);

  useEffect(() => {
    const searchParams = new URLSearchParams(window.location.search);
    const share = searchParams.get('share');

    if (share) {
      try {
        const parsed = JSON.parse(decodeURIComponent(share));
        const allSounds: Record<string, string> = {};

        sounds.categories.forEach(category => {
          category.sounds.forEach(sound => {
            allSounds[sound.id] = sound.label;
          });
        });

        const _sharedSounds: Array<{
          id: string;
          label: string;
          volume: number;
        }> = [];

        Object.keys(parsed).forEach(sound => {
          if (allSounds[sound]) {
            _sharedSounds.push({
              id: sound,
              label: allSounds[sound],
              volume: Number(parsed[sound]),
            });
          }
        });

        const layers = parseLayers(searchParams.get('layers'));
        // Links made before the noise generator used recorded noise.
        if (!layers.noise) layers.noise = legacyNoiseLayer(parsed);

        if (_sharedSounds.length || layers.noise || layers.soundscape) {
          setIsOpen(true);
          setSharedSounds(_sharedSounds);
          setSharedLayers(layers);
        }
      } catch {
        return;
      } finally {
        history.pushState({}, '', location.href.split('?')[0]);
      }
    }
  }, []);

  const handleOverride = () => {
    const newSounds: Record<string, number> = {};

    sharedSounds.forEach(sound => {
      newSounds[sound.id] = sound.volume;
    });

    override(newSounds, false, sharedLayers);
    setIsOpen(false);
    showSnackbar('Done! You can now play the new selection.');
  };

  useCloseListener(() => setIsOpen(false));

  return (
    <Modal show={isOpen} onClose={() => setIsOpen(false)}>
      <ModalHeader>
        <div>
          <ModalTitle>New sound mix detected!</ModalTitle>
          <ModalDescription>
            Someone has shared the following mix with you. Would you want to
            override your current selection?
          </ModalDescription>
        </div>
      </ModalHeader>
      <div className={styles.sounds}>
        {sharedLayers.soundscape && (
          <div className={styles.sound}>
            {getSoundscape(sharedLayers.soundscape.id)?.label} soundscape
          </div>
        )}
        {sharedLayers.sleepAid && <div className={styles.sound}>Sleep aid</div>}
        {sharedLayers.noise && (
          <div className={styles.sound}>
            {NOISE_PRESETS.find(p => p.id === sharedLayers.noise?.preset)
              ?.label ?? 'Custom'}{' '}
            noise
          </div>
        )}
        {sharedSounds.map(sound => (
          <div className={styles.sound} key={sound.id}>
            {sound.label}
          </div>
        ))}
      </div>
      <ModalActions>
        <ModalButton onClick={() => setIsOpen(false)}>Cancel</ModalButton>
        <ModalButton variant="primary" onClick={handleOverride}>
          Override
        </ModalButton>
      </ModalActions>
    </Modal>
  );
}
