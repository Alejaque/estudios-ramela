// Reproductor único de la app. El elemento de audio se crea UNA sola vez y vive
// fuera de las pantallas: por eso el sonido sigue andando mientras se baja por
// el bosquejo, se cambia de estudio o se entra y sale del modo Púlpito.
// Nunca arranca solo: no suena hasta que el usuario toca play. Así, al abrir la
// app, no le saca el audio a otra aplicación que esté sonando.
import { useSyncExternalStore, useEffect } from 'react';
import { AudioTrack, getBlob, listAllTracks, updateTrack } from './audioDb';

export type PlayerState = {
  track: AudioTrack | null;
  playing: boolean;
  loading: boolean;
  time: number;
  duration: number;
  rate: number;
  error: string;
};

const RATE_KEY = 'er_audio_rate';
const RATES = [0.75, 1, 1.25, 1.5, 2];
const posKey = (id: string) => 'er_audio_pos_' + id;

function readRate(): number {
  try {
    const n = Number(localStorage.getItem(RATE_KEY));
    return RATES.includes(n) ? n : 1;
  } catch {
    return 1;
  }
}

let state: PlayerState = {
  track: null,
  playing: false,
  loading: false,
  time: 0,
  duration: 0,
  rate: readRate(),
  error: '',
};

const listeners = new Set<() => void>();
// Oyentes "gruesos": solo les importa si hay audio sonando y cuál es, no el segundo exacto.
// Así la pantalla grande del estudio no se vuelve a dibujar cuatro veces por segundo.
const coarseListeners = new Set<() => void>();

function set(patch: Partial<PlayerState>) {
  const prevPlaying = state.playing;
  const prevTrackId = state.track?.id ?? null;
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
  if (prevPlaying !== state.playing || prevTrackId !== (state.track?.id ?? null)) {
    coarseListeners.forEach((l) => l());
  }
}

let el: HTMLAudioElement | null = null;
let objectUrl: string | null = null;
let restoreAt = 0;
let lastSaved = 0;

function savePosition(force = false) {
  if (!state.track || !el) return;
  const now = Date.now();
  if (!force && now - lastSaved < 4000) return;
  lastSaved = now;
  try {
    localStorage.setItem(posKey(state.track.id), String(Math.floor(el.currentTime)));
  } catch {
    /* sin espacio: no es grave */
  }
}

function updatePositionState() {
  if (!('mediaSession' in navigator) || !el) return;
  const ms = navigator.mediaSession;
  if (typeof ms.setPositionState !== 'function') return;
  const duration = Number.isFinite(el.duration) ? el.duration : 0;
  if (duration <= 0) return;
  try {
    ms.setPositionState({
      duration,
      playbackRate: el.playbackRate || 1,
      position: Math.min(Math.max(el.currentTime, 0), duration),
    });
  } catch {
    /* algunos navegadores no lo soportan */
  }
}

function setMetadata(track: AudioTrack) {
  if (!('mediaSession' in navigator)) return;
  const MS = (window as unknown as { MediaMetadata?: new (init: MediaMetadataInit) => MediaMetadata }).MediaMetadata;
  if (!MS) return;
  try {
    navigator.mediaSession.metadata = new MS({
      title: track.name,
      artist: 'Estudios Ramela',
      album: 'Alejandro Ramela',
    });
  } catch {
    /* sin metadatos: el audio igual suena */
  }
}

function setupMediaSession() {
  if (!('mediaSession' in navigator)) return;
  const ms = navigator.mediaSession;
  const handle = (action: MediaSessionAction, fn: MediaSessionActionHandler | null) => {
    try {
      ms.setActionHandler(action, fn);
    } catch {
      /* acción no soportada */
    }
  };
  handle('play', () => void play());
  handle('pause', () => pause());
  handle('seekbackward', (details) => skip(-(details.seekOffset || 15)));
  handle('seekforward', (details) => skip(details.seekOffset || 15));
  handle('seekto', (details) => {
    if (typeof details.seekTime === 'number') seek(details.seekTime);
  });
}

function ensureEl(): HTMLAudioElement {
  if (el) return el;
  const audio = new Audio();
  audio.preload = 'metadata';
  audio.playbackRate = state.rate;

  audio.addEventListener('loadedmetadata', () => {
    const d = Number.isFinite(audio.duration) ? audio.duration : 0;
    set({ duration: d, loading: false });
    if (restoreAt > 0 && d > 0) {
      try {
        audio.currentTime = Math.min(restoreAt, Math.max(0, d - 3));
      } catch {
        /* no se pudo reanudar: arranca del principio */
      }
      set({ time: audio.currentTime });
    }
    restoreAt = 0;
    const current = state.track;
    if (current && d > 0 && Math.abs((current.duration || 0) - d) > 1) {
      const updated = { ...current, duration: d };
      set({ track: updated });
      updateTrack(updated).catch(() => {});
    }
    updatePositionState();
  });

  audio.addEventListener('durationchange', () => {
    const d = Number.isFinite(audio.duration) ? audio.duration : 0;
    if (d > 0 && Math.abs(d - state.duration) > 1) set({ duration: d });
  });

  audio.addEventListener('timeupdate', () => {
    set({ time: audio.currentTime });
    savePosition();
    updatePositionState();
  });

  audio.addEventListener('play', () => set({ playing: true, error: '' }));
  audio.addEventListener('pause', () => {
    savePosition(true);
    set({ playing: false });
  });
  audio.addEventListener('ended', () => {
    savePosition(true);
    set({ playing: false, time: 0 });
    if (state.track) {
      try {
        localStorage.setItem(posKey(state.track.id), '0');
      } catch {
        /* nada */
      }
    }
  });
  audio.addEventListener('error', () => {
    set({
      playing: false,
      loading: false,
      error: 'No se pudo reproducir este audio. Si el archivo no es MP3, probá convertirlo a MP3.',
    });
  });

  el = audio;
  return audio;
}

export async function play(): Promise<void> {
  if (!state.track) return;
  const audio = ensureEl();
  try {
    await audio.play();
  } catch {
    set({ playing: false, error: 'El navegador no dejó arrancar el audio. Tocá play otra vez.' });
  }
}

export function pause(): void {
  if (el && !el.paused) el.pause();
}

export function toggle(): void {
  if (!state.track) return;
  if (state.playing) pause();
  else void play();
}

export function seek(seconds: number): void {
  if (!el) return;
  const d = Number.isFinite(el.duration) ? el.duration : state.duration;
  const t = Math.max(0, Math.min(seconds, d > 0 ? d : seconds));
  try {
    el.currentTime = t;
    set({ time: t });
    savePosition(true);
    updatePositionState();
  } catch {
    /* nada */
  }
}

export function skip(delta: number): void {
  if (!el) return;
  seek(el.currentTime + delta);
}

export function setRate(rate: number): void {
  if (!RATES.includes(rate)) return;
  if (el) {
    el.playbackRate = rate;
    el.preservesPitch = true;
  }
  set({ rate });
  try {
    localStorage.setItem(RATE_KEY, String(rate));
  } catch {
    /* nada */
  }
}

/** Abre un audio guardado y lo empieza a reproducir (siempre por un toque del usuario). */
export async function openTrack(track: AudioTrack): Promise<void> {
  set({ track, time: 0, duration: track.duration || 0, loading: true, error: '', playing: false });
  try {
    const blob = await getBlob(track.id);
    if (!blob) {
      set({ loading: false, error: 'Este audio no está guardado en este dispositivo.' });
      return;
    }
    const audio = ensureEl();
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
      objectUrl = null;
    }
    objectUrl = URL.createObjectURL(blob);
    audio.src = objectUrl;
    audio.playbackRate = state.rate;
    audio.preservesPitch = true;
    let saved = 0;
    try {
      saved = Number(localStorage.getItem(posKey(track.id)) || 0) || 0;
    } catch {
      saved = 0;
    }
    restoreAt = saved > 5 ? saved : 0;
    setupMediaSession();
    setMetadata(track);
    await play();
  } catch {
    set({ loading: false, error: 'No se pudo abrir el audio guardado.' });
  }
}

/** Corta y saca el audio del reproductor (el archivo sigue guardado). */
export function stop(): void {
  if (el) {
    el.pause();
    el.removeAttribute('src');
    el.load();
  }
  if (objectUrl) {
    URL.revokeObjectURL(objectUrl);
    objectUrl = null;
  }
  set({ track: null, playing: false, loading: false, time: 0, duration: 0, error: '' });
}

/** Se usa cuando el archivo se borra: si era el que sonaba, se corta. */
export function forgetTrack(id: string): void {
  if (state.track?.id === id) stop();
  try {
    localStorage.removeItem(posKey(id));
  } catch {
    /* nada */
  }
}

const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
};

export function usePlayer(): PlayerState {
  return useSyncExternalStore(subscribe, () => state, () => state);
}

const subscribeCoarse = (cb: () => void) => {
  coarseListeners.add(cb);
  return () => {
    coarseListeners.delete(cb);
  };
};
const getPlaying = () => state.playing;

/** Solo el dato "está sonando sí/no": evita redibujar toda la pantalla en cada segundo. */
export function useIsPlaying(): boolean {
  return useSyncExternalStore(subscribeCoarse, getPlaying, getPlaying);
}

const getCurrentTrackId = () => state.track?.id ?? null;

/** Qué audio está cargado en el reproductor, sin escuchar el avance segundo a segundo. */
export function useCurrentTrackId(): string | null {
  return useSyncExternalStore(subscribeCoarse, getCurrentTrackId, getCurrentTrackId);
}

// Índice de audios por estudio, para el reproductor y para marcar la biblioteca.
let index: Record<string, AudioTrack[]> = {};
const indexListeners = new Set<() => void>();

export async function refreshAudioIndex(): Promise<void> {
  try {
    const all = await listAllTracks();
    const next: Record<string, AudioTrack[]> = {};
    for (const t of all) (next[t.studyId] ||= []).push(t);
    index = next;
    indexListeners.forEach((l) => l());
  } catch {
    /* sin almacenamiento disponible: la app sigue igual */
  }
}

const subscribeIndex = (cb: () => void) => {
  indexListeners.add(cb);
  return () => {
    indexListeners.delete(cb);
  };
};

export function useAudioIndex(): Record<string, AudioTrack[]> {
  useEffect(() => {
    void refreshAudioIndex();
  }, []);
  return useSyncExternalStore(subscribeIndex, () => index, () => index);
}
