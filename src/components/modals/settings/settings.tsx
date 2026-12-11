import {
  Modal,
  ModalDescription,
  ModalHeader,
  ModalTitle,
} from '@/components/modal';
import { Slider } from '@/components/slider';
import { useSettingsStore } from '@/stores/settings';
import { isMobileDevice, type AudioQuality } from '@/lib/audio/performance';
import { audioDiagnostics } from '@/lib/audio/context';
import { cn } from '@/helpers/styles';

import styles from './settings.module.css';

interface SettingsModalProps {
  onClose: () => void;
  show: boolean;
}

export function SettingsModal({ onClose, show }: SettingsModalProps) {
  const globalVolume = useSettingsStore(state => state.globalVolume);
  const alarmVolume = useSettingsStore(state => state.alarmVolume);
  const setGlobalVolume = useSettingsStore(state => state.setGlobalVolume);
  const setAlarmVolume = useSettingsStore(state => state.setAlarmVolume);
  const audioQuality = useSettingsStore(state => state.audioQuality);
  const setAudioQuality = useSettingsStore(state => state.setAudioQuality);

  return (
    <Modal show={show} onClose={onClose}>
      <ModalHeader>
        <div>
          <ModalTitle>Settings</ModalTitle>
          <ModalDescription>
            Adjust volumes and soundscape quality.
          </ModalDescription>
        </div>
      </ModalHeader>

      <div className={styles.settings}>
        <VolumeSetting
          description="Controls the overall level of your sound mix."
          label="Sound volume"
          value={globalVolume}
          onChange={setGlobalVolume}
        />
        <VolumeSetting
          description="Controls timer and countdown alerts."
          label="Alarm volume"
          value={alarmVolume}
          onChange={setAlarmVolume}
        />
        <div className={styles.setting}>
          <div className={styles.settingHeader}>
            <div>
              <p className={styles.label}>Soundscape quality</p>
              <p className={styles.description}>
                Light uses a simpler reverb and fewer voices so soundscapes play
                smoothly on phones. Automatic uses Light on phones and tablets
                {typeof window !== 'undefined'
                  ? ` (this device: ${isMobileDevice() ? 'Light' : 'Full'})`
                  : ''}
                .
              </p>
            </div>
          </div>
          <div
            aria-label="Soundscape quality"
            className={styles.segmented}
            role="radiogroup"
          >
            {(
              [
                ['auto', 'Automatic'],
                ['full', 'Full'],
                ['light', 'Light'],
              ] as Array<[AudioQuality, string]>
            ).map(([value, label]) => (
              <button
                aria-checked={audioQuality === value}
                className={cn(audioQuality === value && styles.selected)}
                key={value}
                role="radio"
                type="button"
                onClick={() => setAudioQuality(value)}
              >
                {label}
              </button>
            ))}
          </div>
          <AudioDiagnostics />
        </div>
      </div>
    </Modal>
  );
}

interface VolumeSettingProps {
  description: string;
  label: string;
  onChange: (volume: number) => void;
  value: number;
}

function VolumeSetting({
  description,
  label,
  onChange,
  value,
}: VolumeSettingProps) {
  return (
    <div className={styles.setting}>
      <div className={styles.settingHeader}>
        <div>
          <p className={styles.label}>{label}</p>
          <p className={styles.description}>{description}</p>
        </div>
        <span className={styles.value}>{Math.round(value * 100)}%</span>
      </div>
      <Slider
        ariaLabel={label}
        max={100}
        min={0}
        value={value * 100}
        onChange={nextValue => onChange(nextValue / 100)}
      />
    </div>
  );
}

/** What the browser actually granted; useful when tracking down crackles. */
function AudioDiagnostics() {
  const info = audioDiagnostics();

  return (
    <p className={styles.description}>
      {info
        ? `Audio on this device: ${info.baseLatencyMs + info.outputLatencyMs} ms buffer, ${info.renderQuantum}-frame blocks, ${info.sampleRate / 1000} kHz. A larger buffer protects against crackles; quality changes to the buffer apply after reopening the app.`
        : 'Play something to see the audio buffer this device uses.'}
    </p>
  );
}
