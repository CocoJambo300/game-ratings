import { useEffect, useState } from 'react';
import { useStore } from '../app/store';

// Uploaded covers are addressed by Telegram file_id, which never changes for a
// given file, so each image is downloaded once per device and kept in IndexedDB.
// Layers: object URL in memory → IndexedDB blob → provider.getCoverImage().

const DB_NAME = 'game-ratings-covers';
const STORE = 'covers';

let dbPromise: Promise<IDBDatabase | null> | null = null;

function openDb(): Promise<IDBDatabase | null> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve) => {
      try {
        const req = indexedDB.open(DB_NAME, 1);
        req.onupgradeneeded = () => req.result.createObjectStore(STORE);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null); // IndexedDB unavailable: work without a persistent cache
      }
    });
  }
  return dbPromise;
}

async function idbGet(key: string): Promise<Blob | null> {
  const db = await openDb();
  if (!db) return null;
  return new Promise((resolve) => {
    const req = db.transaction(STORE, 'readonly').objectStore(STORE).get(key);
    req.onsuccess = () => resolve(req.result instanceof Blob ? req.result : null);
    req.onerror = () => resolve(null);
  });
}

async function idbPut(key: string, blob: Blob): Promise<void> {
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(blob, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
}

const memory = new Map<string, string>();
const inflight = new Map<string, Promise<string>>();

/** Puts a freshly uploaded image into the cache so it shows instantly. */
export async function primeCover(fileId: string, blob: Blob): Promise<void> {
  if (!memory.has(fileId)) memory.set(fileId, URL.createObjectURL(blob));
  await idbPut(fileId, blob);
}

function resolveCover(fileId: string, fetchBlob: (id: string) => Promise<Blob>): Promise<string> {
  const cached = memory.get(fileId);
  if (cached) return Promise.resolve(cached);
  let p = inflight.get(fileId);
  if (!p) {
    p = (async () => {
      let blob = await idbGet(fileId);
      if (!blob) {
        blob = await fetchBlob(fileId);
        void idbPut(fileId, blob);
      }
      const url = URL.createObjectURL(blob);
      memory.set(fileId, url);
      return url;
    })().finally(() => inflight.delete(fileId));
    inflight.set(fileId, p);
  }
  return p;
}

export type CoverState = { status: 'idle' | 'loading' | 'error'; src: null } | { status: 'ready'; src: string };

/** Object URL for an uploaded cover, loading and caching it as needed. */
export function useCoverFile(fileId: string | null): CoverState {
  const { getCoverImage } = useStore();
  const [state, setState] = useState<CoverState>(() => {
    const cached = fileId ? memory.get(fileId) : undefined;
    return cached ? { status: 'ready', src: cached } : { status: fileId ? 'loading' : 'idle', src: null };
  });

  useEffect(() => {
    if (!fileId) {
      setState({ status: 'idle', src: null });
      return;
    }
    let cancelled = false;
    const cached = memory.get(fileId);
    if (cached) {
      setState({ status: 'ready', src: cached });
      return;
    }
    setState({ status: 'loading', src: null });
    resolveCover(fileId, getCoverImage)
      .then((src) => !cancelled && setState({ status: 'ready', src }))
      .catch(() => !cancelled && setState({ status: 'error', src: null }));
    return () => {
      cancelled = true;
    };
  }, [fileId, getCoverImage]);

  return state;
}
