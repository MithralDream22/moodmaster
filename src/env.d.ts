/// <reference types="astro/client" />

declare module '*.module.css';

interface AudioSession {
  type:
    | 'auto'
    | 'playback'
    | 'transient'
    | 'transient-solo'
    | 'ambient'
    | 'play-and-record';
}

interface Navigator {
  /** Audio Session API (Safari) */
  audioSession?: AudioSession;
}
