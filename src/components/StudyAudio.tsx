import React, { useRef, useState } from 'react';
import { Headphones, Play, Pause, Plus, Trash2, Download, Loader2 } from 'lucide-react';
import { AudioTrack, deleteTrack, getBlob, newTrackId, saveTrack } from '../audio/audioDb';
import { forgetTrack, openTrack, refreshAudioIndex, toggle, useAudioIndex, usePlayer } from '../audio/player';

function fmtTime(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '—';
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.floor(sec % 60);
  return h > 0
    ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
    : `${m}:${String(s).padStart(2, '0')}`;
}

function fmtSize(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  return mb >= 1 ? `${mb.toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/** Lee la duración real del archivo al guardarlo, para mostrarla sin tener que reproducirlo. */
function measureDuration(file: File): Promise<number | undefined> {
  return new Promise((resolve) => {
    let url = '';
    try {
      url = URL.createObjectURL(file);
    } catch {
      resolve(undefined);
      return;
    }
    const audio = new Audio();
    audio.preload = 'metadata';
    let settled = false;
    const finish = (value?: number) => {
      if (settled) return;
      settled = true;
      try {
        URL.revokeObjectURL(url);
      } catch {
        /* nada */
      }
      audio.removeAttribute('src');
      resolve(value);
    };
    audio.addEventListener('loadedmetadata', () => finish(Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : undefined), { once: true });
    audio.addEventListener('error', () => finish(undefined), { once: true });
    setTimeout(() => finish(Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : undefined), 8000);
    audio.src = url;
  });
}

function fmtDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

export function StudyAudio({ studyId, studyTitle }: { studyId: string; studyTitle: string }) {
  const all = useAudioIndex();
  const tracks = all[studyId] || [];
  const player = usePlayer();
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  async function addFiles(files: FileList | null) {
    if (!files || !files.length) return;
    setBusy(true);
    setMsg('');
    const added: string[] = [];
    try {
      for (const file of Array.from(files)) {
        const looksAudio = file.type.startsWith('audio/') || /\.(mp3|m4a|aac|wav|ogg|oga|opus|webm|flac)$/i.test(file.name);
        if (!looksAudio) {
          setMsg(`"${file.name}" no parece un archivo de audio. Elegí un MP3, M4A o WAV.`);
          continue;
        }
        const duration = await measureDuration(file);
        const track: AudioTrack = {
          id: newTrackId(),
          studyId,
          name: file.name,
          mime: file.type || 'audio/mpeg',
          size: file.size,
          duration,
          addedAt: new Date().toISOString(),
        };
        await saveTrack(track, file);
        added.push(file.name);
      }
      await refreshAudioIndex();
      if (added.length === 1) setMsg('Audio guardado en este dispositivo. Ya podés escucharlo sin señal.');
      else if (added.length > 1) setMsg(`${added.length} audios guardados en este dispositivo.`);
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'No se pudo guardar el audio.');
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  }

  async function remove(track: AudioTrack) {
    if (!confirm(`¿Quitar "${track.name}" de este dispositivo? El archivo se borra de la app; si lo tenés en otro lado, no se toca.`)) return;
    try {
      forgetTrack(track.id);
      await deleteTrack(track.id);
      await refreshAudioIndex();
      setMsg('Audio quitado de este dispositivo.');
    } catch {
      setMsg('No se pudo quitar el audio.');
    }
  }

  async function download(track: AudioTrack) {
    try {
      const blob = await getBlob(track.id);
      if (!blob) {
        setMsg('El archivo no está en este dispositivo.');
        return;
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = track.name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 15000);
    } catch {
      setMsg('No se pudo guardar una copia del audio.');
    }
  }

  return (
    <section className="mb-5 rounded-2xl border border-[#cbd4c9] dark:border-[#405245] p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-serif text-xl flex items-center gap-2">
          <Headphones size={20} /> Audio del estudio
        </h2>
        <button
          type="button"
          className="library-control text-sm"
          onClick={() => inputRef.current?.click()}
          disabled={busy}
        >
          {busy ? <Loader2 size={16} className="animate-spin" /> : <Plus size={16} />} Agregar audio
        </button>
        <input
          ref={inputRef}
          type="file"
          accept="audio/*,.mp3,.m4a,.aac,.wav,.ogg,.opus,.webm,.flac"
          multiple
          className="hidden"
          aria-label="Elegir archivo de audio para este estudio"
          onChange={(e) => void addFiles(e.target.files)}
        />
      </div>

      {tracks.length === 0 ? (
        <p className="text-sm mt-3 opacity-80">
          Todavía no hay audio guardado para este estudio. Agregá el MP3 de práctica o la grabación de la
          predicación: queda guardado en este dispositivo y se escucha sin señal.
        </p>
      ) : (
        <ul className="mt-3 space-y-2">
          {tracks.map((t) => {
            const isCurrent = player.track?.id === t.id;
            return (
              <li
                key={t.id}
                className={`rounded-xl border p-3 ${
                  isCurrent
                    ? 'border-[#315b46] bg-[#e3ebe0] dark:bg-[#263b2d] dark:border-[#5c8a70]'
                    : 'border-[#d8ded5] dark:border-[#3a4c41]'
                }`}
              >
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    aria-label={isCurrent && player.playing ? `Pausar ${t.name}` : `Escuchar ${t.name}`}
                    title={isCurrent && player.playing ? 'Pausar' : 'Escuchar'}
                    onClick={() => (isCurrent ? toggle() : void openTrack(t))}
                    className="shrink-0 rounded-full bg-[#315b46] text-white w-11 h-11 flex items-center justify-center"
                  >
                    {isCurrent && player.playing ? <Pause size={20} /> : <Play size={20} />}
                  </button>
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold break-words leading-snug">{t.name}</p>
                    <p className="text-xs opacity-70 mt-0.5">
                      {isCurrent && player.duration > 0 ? fmtTime(player.duration) : fmtTime(t.duration || 0)}
                      {' · '}
                      {fmtSize(t.size)}
                      {' · '}
                      {fmtDate(t.addedAt)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void download(t)}
                    aria-label={`Guardar una copia de ${t.name}`}
                    title="Guardar una copia en Descargas"
                    className="p-2 rounded-lg hover:bg-black/5 dark:hover:bg-white/10"
                  >
                    <Download size={18} />
                  </button>
                  <button
                    type="button"
                    onClick={() => void remove(t)}
                    aria-label={`Quitar ${t.name}`}
                    title="Quitar de este dispositivo"
                    className="p-2 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 text-[#8a3a2f] dark:text-[#e0a79b]"
                  >
                    <Trash2 size={18} />
                  </button>
                </div>
                {isCurrent && (
                  <div className="mt-2 flex items-center gap-2 text-xs">
                    <span className="tabular-nums">{fmtTime(player.time)}</span>
                    <div className="flex-1 h-1.5 rounded-full bg-black/15 dark:bg-white/15 overflow-hidden">
                      <div
                        className="h-full bg-[#315b46] dark:bg-[#8fc3a4]"
                        style={{ width: `${player.duration > 0 ? Math.min(100, (player.time / player.duration) * 100) : 0}%` }}
                      />
                    </div>
                    <span className="tabular-nums">{fmtTime(player.duration)}</span>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {player.track && player.error && <p className="text-sm mt-3 text-[#8a3a2f] dark:text-[#e0a79b]">{player.error}</p>}
      {msg && <p className="text-sm mt-3 opacity-80">{msg}</p>}
      <p className="text-xs mt-3 opacity-60">
        El audio se guarda solo en este dispositivo (tablet, celular o PC) y no se sube a la nube. Para
        tenerlo en otro equipo, usá "Guardar una copia" y agregalo ahí.
      </p>
      <p className="sr-only">{studyTitle}</p>
    </section>
  );
}
