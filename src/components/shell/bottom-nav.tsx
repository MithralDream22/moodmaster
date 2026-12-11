import {
  TbLayoutGrid,
  TbMoonStars,
  TbSparkles,
  TbWaveSine,
} from 'react-icons/tb/index';

import { cn } from '@/helpers/styles';
import type { View } from './sidebar';

import styles from './bottom-nav.module.css';

const items: Array<{ icon: React.ReactNode; label: string; view: View }> = [
  { icon: <TbSparkles />, label: 'Soundscapes', view: 'soundscapes' },
  { icon: <TbWaveSine />, label: 'Noise', view: 'noise' },
  { icon: <TbMoonStars />, label: 'Sleep aid', view: 'sleep-aid' },
  { icon: <TbLayoutGrid />, label: 'Sounds', view: 'sounds' },
];

export function BottomNav({
  onNavigate,
  view,
}: {
  onNavigate: (view: View) => void;
  view: View;
}) {
  return (
    <nav aria-label="Sections" className={styles.nav}>
      {items.map(item => (
        <button
          aria-current={view === item.view ? 'page' : undefined}
          className={cn(styles.item, view === item.view && styles.active)}
          key={item.view}
          type="button"
          onClick={() => onNavigate(item.view)}
        >
          <span aria-hidden="true">{item.icon}</span>
          {item.label}
        </button>
      ))}
    </nav>
  );
}
