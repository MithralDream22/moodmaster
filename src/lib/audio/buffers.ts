import { getAudioGraph } from './context';

const cache = new Map<string, AudioBuffer>();
const inflight = new Map<string, Promise<AudioBuffer>>();

/**
 * Fetch and decode an audio file once; concurrent callers share the request.
 */
export function loadBuffer(src: string): Promise<AudioBuffer> {
  const cached = cache.get(src);
  if (cached) return Promise.resolve(cached);

  const pending = inflight.get(src);
  if (pending) return pending;

  const { ctx } = getAudioGraph();

  const promise = fetch(src)
    .then(response => {
      if (!response.ok) throw new Error(`Failed to load ${src}`);
      return response.arrayBuffer();
    })
    .then(data => ctx.decodeAudioData(data))
    .then(buffer => {
      cache.set(src, buffer);
      inflight.delete(src);
      return buffer;
    })
    .catch(error => {
      inflight.delete(src);
      throw error;
    });

  inflight.set(src, promise);

  return promise;
}

export function getCachedBuffer(src: string) {
  return cache.get(src) ?? null;
}
