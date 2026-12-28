/**
 * Sound effects.
 *
 * Every clip in static/audio is synthesised by scripts/make_sounds.py, so there
 * is nothing to license and nothing to download. Browsers refuse to play audio
 * before the user has touched the page, so `arm()` is called on the first
 * interaction and silently does nothing until then.
 */
import { assets } from '$app/paths';

export type SoundName =
  | 'home'
  | 'card'
  | 'ghee'
  | 'coin'
  | 'win'
  | 'buzzer'
  | 'lifafa'
  | 'mela'
  | 'mandi'
  | 'chori';

const FILES: Record<SoundName, string> = {
  home: `${assets}/audio/home.mp3`,
  card: `${assets}/audio/card.wav`,
  ghee: `${assets}/audio/ghee.wav`,
  coin: `${assets}/audio/coin.wav`,
  win: `${assets}/audio/win.wav`,
  buzzer: `${assets}/audio/buzzer.wav`,
  lifafa: `${assets}/audio/lifafa.mp3`,
  mela: `${assets}/audio/mela.mp3`,
  mandi: `${assets}/audio/mandi.mp3`,
  chori: `${assets}/audio/chori.mp3`
};

/** Home and win are long and rarely retriggered; the rest are fired in bursts. */
const LOOPED: SoundName[] = ['home', 'win'];

const KEY = 'jodhana:muted';
const held = new Map<SoundName, HTMLAudioElement>();
let muted = false;
let armed = false;

if (typeof localStorage !== 'undefined') {
  try {
    muted = localStorage.getItem(KEY) === '1';
  } catch {
    /* private mode */
  }
}

export const isMuted = (): boolean => muted;

export function setMuted(next: boolean): void {
  muted = next;
  try {
    localStorage.setItem(KEY, next ? '1' : '0');
  } catch {
    /* private mode: the choice just won't persist */
  }
  if (next) held.forEach((audio) => audio.pause());
  if (next) stopHome();
}

export const toggleMuted = (): boolean => {
  setMuted(!muted);
  return muted;
};

/** Browsers only allow audio after a gesture; call this from the first one. */
export function arm(): void {
  armed = true;
}

/** The landing music sits under the page, never over it. */
const HOME_VOLUME = 0.25;

let homeTrack: HTMLAudioElement | null = null;

/** Landing-page music: loops until the visitor leaves the page. */
export function startHome(): void {
  if (muted || !armed || typeof Audio === 'undefined') return;
  homeTrack ??= new Audio(FILES.home);
  homeTrack.loop = true;
  homeTrack.volume = HOME_VOLUME;
  void homeTrack.play().catch(() => {
    /* the browser said no; nothing to do */
  });
}

export function stopHome(): void {
  if (!homeTrack) return;
  homeTrack.pause();
  homeTrack.currentTime = 0;
}

/** Event clips: one at a time, fading out over a second at the end. */
let eventClip: { audio: HTMLAudioElement; timer: ReturnType<typeof setInterval> | null } | null = null;

export function playEvent(name: SoundName, volume = 0.5): void {
  if (muted || !armed || typeof Audio === 'undefined') return;
  stopEvent(0);
  const audio = new Audio(FILES[name]);
  audio.volume = volume;
  void audio.play().catch(() => {
    /* blocked or interrupted: the animation still runs */
  });
  eventClip = { audio, timer: null };
}

/** Fade the event clip out over `ms` and stop it. */
export function stopEvent(ms = 1000): void {
  if (!eventClip) return;
  const { audio } = eventClip;
  if (eventClip.timer) clearInterval(eventClip.timer);
  if (ms <= 0) {
    audio.pause();
    audio.currentTime = 0;
    eventClip = null;
    return;
  }
  const start = audio.volume;
  const steps = Math.max(1, Math.round(ms / 50));
  let i = 0;
  const timer = setInterval(() => {
    i += 1;
    const left = Math.max(0, 1 - i / steps);
    audio.volume = start * left;
    if (i >= steps) {
      clearInterval(timer);
      audio.pause();
      audio.currentTime = 0;
      eventClip = null;
    }
  }, 50);
  eventClip.timer = timer;
}

export function play(name: SoundName, volume = 0.55): void {
  if (muted || !armed || typeof Audio === 'undefined') return;

  let audio: HTMLAudioElement;
  if (LOOPED.includes(name)) {
    audio = held.get(name) ?? new Audio(FILES[name]);
    held.set(name, audio);
    audio.currentTime = 0;
  } else {
    audio = new Audio(FILES[name]);
  }

  audio.volume = volume;
  void audio.play().catch(() => {
    /* a blocked or interrupted clip must never break a move */
  });
}
