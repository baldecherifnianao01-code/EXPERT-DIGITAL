/**
 * Stockage binaire réel dans IndexedDB pour conserver les fichiers importés
 * (PDF, Word, Excel, images, archives, etc.) sans saturer le quota localStorage.
 */

const DB_NAME = 'expert_digital_files_v1';
const DB_VERSION = 1;
const STORE_NAME = 'blobs';

export const MAX_UPLOAD_SIZE_BYTES = 25 * 1024 * 1024; // 25 Mo par fichier
export const SOFT_STORAGE_QUOTA_BYTES = 250 * 1024 * 1024; // 250 Mo indicatif local

interface StoredBlobRecord {
  id: string;
  blob: Blob;
  fileName: string;
  mimeType: string;
  updatedAt: string;
}

function isIndexedDbSupported(): boolean {
  return typeof window !== 'undefined' && typeof window.indexedDB !== 'undefined';
}

function openFileDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!isIndexedDbSupported()) {
      reject(new Error('Le stockage local de fichiers (IndexedDB) n’est pas pris en charge.'));
      return;
    }
    const request = window.indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error || new Error('Impossible d’ouvrir le coffre de fichiers local.'));
  });
}

export async function saveFileBlob(
  id: string,
  file: Blob,
  fileName: string,
  mimeType: string,
): Promise<void> {
  const db = await openFileDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const record: StoredBlobRecord = {
      id,
      blob: file,
      fileName,
      mimeType: mimeType || file.type || 'application/octet-stream',
      updatedAt: new Date().toISOString(),
    };
    store.put(record);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error || new Error('Erreur lors de l’enregistrement du fichier.'));
    };
  });
}

export async function getFileBlob(id: string): Promise<StoredBlobRecord | null> {
  if (!isIndexedDbSupported()) return null;
  const db = await openFileDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const req = store.get(id);
    req.onsuccess = () => {
      db.close();
      resolve((req.result as StoredBlobRecord | undefined) || null);
    };
    req.onerror = () => {
      db.close();
      reject(req.error || new Error('Erreur lors de la lecture du fichier.'));
    };
  });
}

export async function deleteFileBlob(id: string): Promise<void> {
  if (!isIndexedDbSupported()) return;
  try {
    const db = await openFileDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error);
      };
    });
  } catch (err) {
    console.warn('Impossible de supprimer le fichier binaire :', err);
  }
}

export async function clearAllFileBlobs(): Promise<void> {
  if (!isIndexedDbSupported()) return;
  try {
    const db = await openFileDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error);
      };
    });
  } catch (err) {
    console.warn('Impossible de vider le stockage binaire :', err);
  }
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10_240 ? 1 : 0)} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(bytes < 10 * 1024 * 1024 ? 2 : 1)} Mo`;
}

export function getFileExtension(fileName: string): string {
  const parts = (fileName || '').split('.');
  if (parts.length < 2) return '';
  return parts.pop()?.toUpperCase().slice(0, 6) || '';
}

export type PreviewKind = 'image' | 'pdf' | 'text' | 'unsupported';

export function getPreviewKind(mimeType: string, fileName: string): PreviewKind {
  const mime = (mimeType || '').toLowerCase();
  const ext = getFileExtension(fileName).toLowerCase();
  if (mime.startsWith('image/') || ['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg'].includes(ext)) {
    return 'image';
  }
  if (mime === 'application/pdf' || ext === 'pdf') {
    return 'pdf';
  }
  if (
    mime.startsWith('text/') ||
    mime === 'application/json' ||
    ['txt', 'csv', 'md', 'json', 'log', 'xml'].includes(ext)
  ) {
    return 'text';
  }
  return 'unsupported';
}

export function triggerBlobDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName || 'document';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
