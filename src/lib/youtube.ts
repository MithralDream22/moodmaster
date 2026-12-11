/** Helpers for the YouTube-based sleep aid. */

const ID = /^[\w-]{11}$/;

/**
 * Extract a video id from any common YouTube link (youtu.be, watch?v=,
 * shorts, embed, live, music, mobile) or a bare 11-character id.
 */
export function parseYouTubeId(input: string): string | null {
  const text = input.trim();
  if (ID.test(text)) return text;

  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    return null;
  }

  const host = url.hostname.replace(/^(www|m|music)\./, '');
  let id: string | null = null;

  if (host === 'youtu.be') {
    id = url.pathname.split('/')[1] ?? null;
  } else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    id =
      url.searchParams.get('v') ??
      url.pathname.match(/^\/(?:embed|shorts|live|v)\/([\w-]{11})/)?.[1] ??
      null;
  }

  return id && ID.test(id) ? id : null;
}

/** Earliest and latest start, as fractions of the video's length. */
export const START_WINDOW: [number, number] = [0.1, 0.79];

/**
 * A random start point at least 10% into the video and at least 21% before
 * its end, so there is always plenty left to play.
 */
export function randomStart(duration: number, random = Math.random) {
  const [from, to] = START_WINDOW;
  return Math.floor(duration * (from + random() * (to - from)));
}

export function thumbnailUrl(id: string) {
  return `https://i.ytimg.com/vi/${id}/mqdefault.jpg`;
}

export function watchUrl(id: string) {
  return `https://www.youtube.com/watch?v=${id}`;
}

export function formatDuration(seconds: number) {
  const s = Math.round(seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s % 60)}` : `${m}:${pad(s % 60)}`;
}

/** Title and channel via YouTube's oEmbed endpoint; null if unreachable. */
export async function fetchVideoInfo(
  id: string,
): Promise<{ author: string; title: string } | null> {
  try {
    const response = await fetch(
      `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(watchUrl(id))}`,
    );
    if (!response.ok) return null;
    const data = (await response.json()) as {
      author_name?: string;
      title?: string;
    };
    return data.title
      ? { author: data.author_name ?? '', title: data.title }
      : null;
  } catch {
    return null;
  }
}
