import React from 'react';
import { Pause, Play, RotateCcw, RotateCw, X, Loader2, Gauge } from 'lucide-react';
import { seek, setRate, skip, stop, toggle, usePlayer } from '../audio/player';

function fmt(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.floor(sec % 60);
  return h > 0
    ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
    : `${m}:${String(s).padStart(2, '0')}`;
}

const NEXT_RATE: Record<string, number> = { '0.75': 1, '1': 1.25, '1.25': 1.5, '1.5': 2, '2': 0.75 };

/**
 * Barra fija del reproductor. Vive fuera del estudio y del púlpito, así que el
 * audio sigue sonando mientras se recorre el bosquejo o se predica.
 * `compact` es la versión baja que se usa dentro del modo Púlpito, para no
 * quitarle lugar al texto.
 */
export function MiniPlayer({ compact = false }: { compact?: boolean }) {
  const p = usePlayer();
  if (!p.track) return null;

  const skipBack = (
    <button
      type="button"
      onClick={() => skip(-15)}
      aria-label="Retroceder 15 segundos"
      title="Retroceder 15 segundos"
      className="relative p-2 rounded-lg hover:bg-white/10"
    >
      <RotateCcw size={compact ? 20 : 22} />
      <span className="absolute inset-0 flex items-center justify-center pt-0.5 text-[9px] font-bold">15</span>
    </button>
  );
  const playBtn = (
    <button
      type="button"
      onClick={toggle}
      aria-label={p.playing ? 'Pausar audio' : 'Reproducir audio'}
      title={p.playing ? 'Pausar' : 'Reproducir'}
      className={`${compact ? 'w-10 h-10' : 'w-12 h-12'} rounded-full bg-[#7fbf9b] text-[#12241b] flex items-center justify-center shrink-0`}
    >
      {p.loading ? <Loader2 size={20} className="animate-spin" /> : p.playing ? <Pause size={compact ? 20 : 24} /> : <Play size={compact ? 20 : 24} />}
    </button>
  );
  const skipFwd = (
    <button
      type="button"
      onClick={() => skip(15)}
      aria-label="Adelantar 15 segundos"
      title="Adelantar 15 segundos"
      className="relative p-2 rounded-lg hover:bg-white/10"
    >
      <RotateCw size={compact ? 20 : 22} />
      <span className="absolute inset-0 flex items-center justify-center pt-0.5 text-[9px] font-bold">15</span>
    </button>
  );
  const rateBtn = (
    <button
      type="button"
      onClick={() => setRate(NEXT_RATE[String(p.rate)] ?? 1)}
      aria-label={`Velocidad ${p.rate}x. Tocar para cambiar`}
      title="Velocidad de reproducción"
      className="flex items-center gap-1 px-2 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-bold tabular-nums"
    >
      <Gauge size={14} /> {p.rate}x
    </button>
  );

  if (compact) {
    return (
      <div
        className="flex w-full items-center gap-2 px-3 py-1 no-print border-b border-white/10 bg-black/40 text-[#f2efe6]"
        role="region"
        aria-label="Reproductor del audio del estudio"
      >
        {playBtn}
        <p className="hidden sm:block truncate max-w-[260px] text-xs font-semibold" title={p.track.name}>{p.track.name}</p>
        {skipBack}
        {skipFwd}
        <span className="text-[11px] tabular-nums text-[#c9d8cf] whitespace-nowrap">
          {fmt(p.time)} / {fmt(p.duration)}
        </span>
        <input
          type="range"
          min={0}
          max={p.duration > 0 ? p.duration : 0}
          step={0.5}
          value={Math.min(p.time, p.duration || 0)}
          onChange={(e) => seek(Number(e.target.value))}
          aria-label="Posición del audio"
          className="min-w-0 flex-1 accent-[#7fbf9b] cursor-pointer"
        />
        {rateBtn}
        <button
          type="button"
          onClick={stop}
          aria-label="Cerrar el reproductor"
          title="Cerrar el reproductor (el audio queda guardado)"
          className="p-2 rounded-lg hover:bg-white/10"
        >
          <X size={18} />
        </button>
        {p.error && <span className="text-[11px] text-[#f0b7a8]">{p.error}</span>}
      </div>
    );
  }

  return (
    <>
      <div aria-hidden="true" className="h-24 no-print" />
      <div
        className="fixed inset-x-0 bottom-0 z-[70] no-print border-t border-[#3f5a4a] bg-[#16241d] text-[#f2efe6] shadow-[0_-6px_20px_rgba(0,0,0,0.25)]"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
        role="region"
        aria-label="Reproductor del audio del estudio"
      >
        <div className="mx-auto max-w-4xl px-3 py-2">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <div className="w-full min-w-0 sm:w-auto sm:flex-1">
              <p className="truncate text-sm font-semibold leading-tight" title={p.track.name}>
                {p.track.name}
              </p>
              <p className="text-[11px] tabular-nums text-[#a9c2b4] leading-tight">
                {fmt(p.time)} / {fmt(p.duration)}
                {p.loading ? ' · abriendo…' : ''}
              </p>
            </div>
            <div className="ml-auto flex items-center gap-1">
              {skipBack}
              {playBtn}
              {skipFwd}
              {rateBtn}
              <button
                type="button"
                onClick={stop}
                aria-label="Cerrar el reproductor"
                title="Cerrar el reproductor (el audio queda guardado)"
                className="p-2 rounded-lg hover:bg-white/10"
              >
                <X size={20} />
              </button>
            </div>
          </div>

          <input
            type="range"
            min={0}
            max={p.duration > 0 ? p.duration : 0}
            step={0.5}
            value={Math.min(p.time, p.duration || 0)}
            onChange={(e) => seek(Number(e.target.value))}
            aria-label="Posición del audio"
            className="mt-1 w-full accent-[#7fbf9b] cursor-pointer"
          />
          {p.error && <p className="text-[11px] text-[#f0b7a8] pb-1">{p.error}</p>}
        </div>
      </div>
    </>
  );
}
