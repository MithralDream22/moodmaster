import { getAssetPath } from '@/helpers/path';
import { useMemo, useEffect, useState } from 'react';
import { IoCopyOutline, IoCheckmark } from 'react-icons/io5/index';

import {
  Modal,
  ModalDescription,
  ModalHeader,
  ModalTitle,
} from '@/components/modal';

import { useCopy } from '@/hooks/use-copy';
import { useSoundStore } from '@/stores/sound';

import styles from './share-link.module.css';

interface ShareLinkModalProps {
  onClose: () => void;
  show: boolean;
}

export function ShareLinkModal({ onClose, show }: ShareLinkModalProps) {
  const [isMounted, setIsMounted] = useState(false);
  const sounds = useSoundStore(state => state.sounds);
  const noise = useSoundStore(state => state.noise);
  const soundscape = useSoundStore(state => state.soundscape);
  const sleepAid = useSoundStore(state => state.sleepAid);
  const getLayers = useSoundStore(state => state.getLayers);
  const { copy, copying } = useCopy();

  const selected = useMemo(() => {
    return Object.keys(sounds)
      .map(sound => ({
        id: sound,
        isSelected: sounds[sound].isSelected,
        volume: sounds[sound].volume.toFixed(2),
      }))
      .filter(sound => sound.isSelected);
  }, [sounds, JSON.stringify(sounds)]); // eslint-disable-line

  const string = useMemo(() => {
    const object: Record<string, number> = {};

    selected.forEach(sound => {
      object[sound.id] = Number(sound.volume);
    });

    return JSON.stringify(object);
  }, [selected]);

  const layers = useMemo(() => {
    const value = getLayers();
    if (!value.noise && !value.soundscape && !value.sleepAid) return '';
    return `&layers=${encodeURIComponent(JSON.stringify(value))}`;
  }, [getLayers, noise, soundscape, sleepAid]); // eslint-disable-line

  const url = useMemo(() => {
    if (!isMounted)
      return `${getAssetPath('/')}?share=${encodeURIComponent(string)}${layers}`;

    return `${window.location.origin}${getAssetPath('/')}?share=${encodeURIComponent(string)}${layers}`;
  }, [string, layers, isMounted]);

  useEffect(() => setIsMounted(true), []);

  return (
    <Modal show={show} onClose={onClose}>
      <ModalHeader>
        <div>
          <ModalTitle>Share your mix</ModalTitle>
          <ModalDescription>
            Copy and send the following link to the person you want to share
            your selection with.
          </ModalDescription>
        </div>
      </ModalHeader>
      <div className={styles.inputWrapper}>
        <input readOnly type="text" value={url} />
        <button onClick={() => copy(url)}>
          {copying ? <IoCheckmark /> : <IoCopyOutline />}
        </button>
      </div>
    </Modal>
  );
}
