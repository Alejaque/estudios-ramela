// Audio de cada estudio: el archivo se guarda en este dispositivo (IndexedDB),
// nunca se sube a la nube. Por eso se escucha sin señal en los anexos.
// Un estudio puede tener más de un audio (por ejemplo, la práctica y la predicación).

export type AudioTrack = {
  id: string;
  studyId: string;
  /** Nombre del archivo, tal como lo eligió el usuario. */
  name: string;
  mime: string;
  size: number;
  /** Duración en segundos (se completa al reproducirlo la primera vez). */
  duration?: number;
  addedAt: string;
};

const DB_NAME = 'er_audio';
const DB_VERSION = 1;
const META = 'meta';
const BLOBS = 'blobs';
const MAX_BYTES = 400 * 1024 * 1024;

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('Este navegador no permite guardar audio.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(META)) {
        const store = db.createObjectStore(META, { keyPath: 'id' });
        store.createIndex('studyId', 'studyId', { unique: false });
      }
      if (!db.objectStoreNames.contains(BLOBS)) {
        db.createObjectStore(BLOBS);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('No se pudo abrir el almacén de audio.'));
  });
  return dbPromise;
}

function done<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export function newTrackId(): string {
  return 'aud-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
}

/** Todos los audios guardados en este dispositivo, el más nuevo primero. */
export async function listAllTracks(): Promise<AudioTrack[]> {
  const db = await openDb();
  const tx = db.transaction(META, 'readonly');
  const rows = await done(tx.objectStore(META).getAll() as IDBRequest<AudioTrack[]>);
  return rows.sort((a, b) => (a.addedAt < b.addedAt ? 1 : -1));
}

export async function getBlob(id: string): Promise<Blob | null> {
  const db = await openDb();
  const tx = db.transaction(BLOBS, 'readonly');
  const blob = await done(tx.objectStore(BLOBS).get(id) as IDBRequest<Blob | undefined>);
  return blob ?? null;
}

export async function saveTrack(track: AudioTrack, blob: Blob): Promise<void> {
  if (blob.size > MAX_BYTES) {
    throw new Error('El archivo es muy grande (más de 400 MB). Probá con un MP3 más liviano.');
  }
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction([META, BLOBS], 'readwrite');
    tx.objectStore(META).put(track);
    tx.objectStore(BLOBS).put(blob, track.id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('No se pudo guardar el audio.'));
    tx.onabort = () => reject(tx.error || new Error('No se pudo guardar el audio.'));
  });
}

/** Actualiza solo los datos del audio (por ejemplo, la duración medida al reproducir). */
export async function updateTrack(track: AudioTrack): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(META, 'readwrite');
    tx.objectStore(META).put(track);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('No se pudo actualizar el audio.'));
  });
}

export async function deleteTrack(id: string): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction([META, BLOBS], 'readwrite');
    tx.objectStore(META).delete(id);
    tx.objectStore(BLOBS).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('No se pudo quitar el audio.'));
  });
}
