
export interface StoredMedia {
  id: string;
  blob: Blob;
  type: 'image' | 'video';
  timestamp: number;
  permanent: boolean;
}

const DB_NAME = 'ChatMediaDB';
const STORE_NAME = 'media';
const DB_VERSION = 1;

export const openDB = (): Promise<IDBDatabase> => {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
};

export const saveMedia = async (id: string, blob: Blob, type: 'image' | 'video', permanent: boolean = false) => {
  const db = await openDB();
  return new Promise<void>((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, 'readwrite');
    const store = transaction.objectStore(STORE_NAME);
    const item: StoredMedia = { id, blob, type, timestamp: Date.now(), permanent };
    const request = store.put(item);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
};

export const getMedia = async (id: string): Promise<StoredMedia | null> => {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, 'readonly');
    const store = transaction.objectStore(STORE_NAME);
    const request = store.get(id);
    request.onsuccess = () => resolve(request.result || null);
    request.onerror = () => reject(request.error);
  });
};

export const cleanupOldMedia = async () => {
  const db = await openDB();
  const transaction = db.transaction(STORE_NAME, 'readwrite');
  const store = transaction.objectStore(STORE_NAME);
  const request = store.getAll();

  request.onsuccess = () => {
    const allMedia = request.result as StoredMedia[];
    const oneWeekInMs = 7 * 24 * 60 * 60 * 1000;
    const now = Date.now();

    allMedia.forEach(media => {
      if (!media.permanent && (now - media.timestamp > oneWeekInMs)) {
        store.delete(media.id);
      }
    });
  };
};

export const saveMediaFromBase64 = async (id: string, base64: string, type: 'image' | 'video', permanent: boolean = false) => {
  const response = await fetch(base64);
  const blob = await response.blob();
  return saveMedia(id, blob, type, permanent);
};
