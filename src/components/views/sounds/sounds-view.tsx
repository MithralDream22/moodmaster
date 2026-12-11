import { useEffect, useMemo } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { BiSolidHeart } from 'react-icons/bi/index';

import { SoundTile } from './sound-tile';
import { sounds as soundCatalog } from '@/data/sounds';
import { useSoundStore } from '@/stores/sound';

import type { Category, Sound } from '@/data/types';

import styles from './sounds-view.module.css';

export function SoundsView({
  focusCategory,
}: {
  focusCategory: string | null;
}) {
  const favorites = useSoundStore(useShallow(state => state.getFavorites()));

  const categories = useMemo(() => {
    const all = soundCatalog.categories;
    const favoriteSounds = favorites
      .map(id => all.flatMap(c => c.sounds).find(sound => sound.id === id))
      .filter(Boolean) as Array<Sound>;

    const list: Array<Category> = [];

    if (favoriteSounds.length) {
      list.push({
        icon: <BiSolidHeart />,
        id: 'favorites',
        sounds: favoriteSounds,
        title: 'Favorites',
      });
    }

    return [...list, ...all];
  }, [favorites]);

  const jump = (id: string) => {
    document
      .getElementById(`category-${id}`)
      ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  useEffect(() => {
    if (!focusCategory) return;
    // Wait a frame so the view has rendered.
    requestAnimationFrame(() =>
      document
        .getElementById(`category-${focusCategory}`)
        ?.scrollIntoView({ block: 'start' }),
    );
  }, [focusCategory]);

  return (
    <div className={styles.view}>
      <nav aria-label="Categories" className={styles.chips}>
        {categories.map(category => (
          <button
            key={category.id}
            type="button"
            onClick={() => jump(category.id)}
          >
            {category.title}
          </button>
        ))}
      </nav>

      {categories.map(category => (
        <section
          aria-labelledby={`category-title-${category.id}`}
          className={styles.category}
          id={`category-${category.id}`}
          key={category.id}
        >
          <h2 id={`category-title-${category.id}`}>
            <span aria-hidden="true">{category.icon}</span>
            {category.title}
            <span className={styles.count}>{category.sounds.length}</span>
          </h2>
          <div className={styles.grid}>
            {category.sounds.map(sound => (
              <SoundTile key={`${category.id}-${sound.id}`} {...sound} />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
