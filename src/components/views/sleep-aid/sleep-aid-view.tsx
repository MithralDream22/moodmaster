import { useState } from 'react';
import {
  TbAlertTriangle,
  TbExternalLink,
  TbPlayerPlayFilled,
  TbPlayerStopFilled,
  TbTrash,
} from 'react-icons/tb/index';

import { useSoundStore } from '@/stores/sound';
import { useSleepAidLibrary, useSleepAidNowPlaying } from '@/stores/sleep-aid';
import {
  fetchVideoInfo,
  formatDuration,
  parseYouTubeId,
  thumbnailUrl,
  watchUrl,
} from '@/lib/youtube';
import { cn } from '@/helpers/styles';

import styles from './sleep-aid-view.module.css';

export function SleepAidView() {
  const sleepAid = useSoundStore(state => state.sleepAid);
  const setSleepAid = useSoundStore(state => state.setSleepAid);
  const play = useSoundStore(state => state.play);
  const locked = useSoundStore(state => state.locked);

  const videos = useSleepAidLibrary(state => state.videos);
  const consent = useSleepAidLibrary(state => state.consent);
  const setConsent = useSleepAidLibrary(state => state.setConsent);
  const addVideo = useSleepAidLibrary(state => state.addVideo);
  const removeVideo = useSleepAidLibrary(state => state.removeVideo);
  const updateVideo = useSleepAidLibrary(state => state.updateVideo);

  const currentId = useSleepAidNowPlaying(state => state.currentId);
  const requestVideo = useSleepAidNowPlaying(state => state.requestVideo);

  const [link, setLink] = useState('');
  const [message, setMessage] = useState<{
    error: boolean;
    text: string;
  } | null>(null);

  const toggle = () => {
    if (locked) return;
    if (sleepAid.isSelected) {
      setSleepAid({ isSelected: false });
    } else {
      setSleepAid({ isSelected: true });
      play();
    }
  };

  const playNow = (id: string) => {
    if (locked) return;
    requestVideo(id);
    if (!sleepAid.isSelected) setSleepAid({ isSelected: true });
    play();
  };

  const add = async (event: React.FormEvent) => {
    event.preventDefault();
    const id = parseYouTubeId(link);

    if (!id) {
      setMessage({
        error: true,
        text: "That doesn't look like a YouTube link. Paste the video's address, for example https://youtu.be/…",
      });
      return;
    }

    const added = addVideo({ author: '', id, title: `YouTube video ${id}` });

    if (!added) {
      setMessage({ error: true, text: 'That video is already in your list.' });
      return;
    }

    setLink('');
    setMessage({ error: false, text: 'Added to your sleep aid videos.' });

    // Fill in the title if YouTube allows it; otherwise it appears once the
    // video first plays.
    const info = await fetchVideoInfo(id);
    if (info) updateVideo(id, info);
  };

  const playable = videos.filter(v => !v.unavailable).length;

  return (
    <div className={styles.view}>
      <section className={styles.hero}>
        <div className={styles.power}>
          <button
            aria-pressed={sleepAid.isSelected}
            className={cn(styles.powerButton, sleepAid.isSelected && styles.on)}
            disabled={locked || (!sleepAid.isSelected && playable === 0)}
            type="button"
            onClick={toggle}
          >
            {sleepAid.isSelected ? (
              <TbPlayerStopFilled />
            ) : (
              <TbPlayerPlayFilled />
            )}
            {sleepAid.isSelected ? 'Remove from mix' : 'Add to mix'}
          </button>
          <p>
            Each time it's added, a video from your list starts at a random
            point between 10% and 79% of the way through, so there's always
            plenty left to play. When one ends, another follows. The player sits
            in the mixer.
          </p>
        </div>

        <div className={styles.notes}>
          {!consent && (
            <div className={styles.note}>
              <p>
                Videos play in YouTube's embedded player, which connects to
                YouTube and lets it collect data under its privacy policy.
              </p>
              <button type="button" onClick={() => setConsent(true)}>
                Allow YouTube
              </button>
            </div>
          )}
          <div className={styles.note}>
            <p>
              <strong>About ads.</strong> YouTube decides whether an ad plays
              before a video, and Moodmaster can't remove it. If you have
              YouTube Premium, sign in to YouTube in this browser and the player
              here plays without ads.
            </p>
          </div>
        </div>
      </section>

      <section aria-labelledby="sleep-aid-videos" className={styles.section}>
        <h2 id="sleep-aid-videos">Your videos</h2>

        <form className={styles.add} onSubmit={add}>
          <label className={styles.srOnly} htmlFor="sleep-aid-link">
            YouTube link
          </label>
          <input
            autoComplete="off"
            id="sleep-aid-link"
            placeholder="Paste a YouTube link"
            type="text"
            value={link}
            onChange={event => {
              setLink(event.target.value);
              setMessage(null);
            }}
          />
          <button disabled={!link.trim()} type="submit">
            Add video
          </button>
        </form>
        {message && (
          <p
            className={cn(styles.message, message.error && styles.error)}
            role={message.error ? 'alert' : 'status'}
          >
            {message.text}
          </p>
        )}

        {videos.length === 0 ? (
          <p className={styles.empty}>
            Your list is empty. Paste a link to a long, calm video, such as an
            audiobook, a lecture or a slow commentary.
          </p>
        ) : (
          <ul className={styles.list}>
            {videos.map(video => {
              const playing = currentId === video.id;

              return (
                <li
                  className={cn(styles.video, playing && styles.playing)}
                  key={video.id}
                >
                  {consent ? (
                    <img
                      alt=""
                      className={styles.thumb}
                      height={90}
                      loading="lazy"
                      src={thumbnailUrl(video.id)}
                      width={160}
                      onError={event => {
                        event.currentTarget.style.visibility = 'hidden';
                      }}
                    />
                  ) : (
                    <span aria-hidden="true" className={styles.thumb} />
                  )}

                  <div className={styles.info}>
                    <span className={styles.title}>{video.title}</span>
                    <span className={styles.meta}>
                      {[
                        video.author,
                        video.duration ? formatDuration(video.duration) : null,
                        playing ? 'Playing now' : null,
                      ]
                        .filter(Boolean)
                        .join(', ')}
                    </span>
                    {video.unavailable && (
                      <span className={styles.warning}>
                        <TbAlertTriangle aria-hidden="true" /> YouTube won't
                        play this one here (removed, private or not embeddable).
                        It's skipped.
                        <button
                          type="button"
                          onClick={() =>
                            updateVideo(video.id, { unavailable: false })
                          }
                        >
                          Try again
                        </button>
                      </span>
                    )}
                  </div>

                  <div className={styles.actions}>
                    <button
                      disabled={locked || video.unavailable || !consent}
                      type="button"
                      onClick={() => playNow(video.id)}
                    >
                      Play now
                    </button>
                    <a
                      aria-label={`Open ${video.title} on YouTube`}
                      href={watchUrl(video.id)}
                      rel="noreferrer"
                      target="_blank"
                      title="Open on YouTube"
                    >
                      <TbExternalLink />
                    </a>
                    <button
                      aria-label={`Remove ${video.title}`}
                      title="Remove from list"
                      type="button"
                      onClick={() => removeVideo(video.id)}
                    >
                      <TbTrash />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
