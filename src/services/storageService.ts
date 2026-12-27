import {
  deleteDoc,
  doc,
  getDoc,
  setDoc,
} from 'firebase/firestore';
import {
  deleteObject,
  getDownloadURL,
  ref,
  uploadBytes,
  uploadBytesResumable,
} from 'firebase/storage';
import { db, storage } from '../lib/firebase';

export interface UploadResult {
  url: string;
  storagePath: string;
}

const IDB_DB_NAME = 'grind_local_media_db';
const IDB_STORE_NAME = 'files';
const resolvedUrlCache = new Map<string, string>();

function inferMimeType(file: File): string {
  if (file.type) return file.type;
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.mp3')) return 'audio/mpeg';
  if (lower.endsWith('.wav')) return 'audio/wav';
  if (lower.endsWith('.ogg')) return 'audio/ogg';
  if (lower.endsWith('.m4a')) return 'audio/mp4';
  if (lower.endsWith('.pdf')) return 'application/pdf';
  return 'application/octet-stream';
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToBlob(base64Parts: string[], mimeType: string): Blob {
  const byteArrays: ArrayBuffer[] = [];
  for (const part of base64Parts) {
    const binary = atob(part);
    const buffer = new ArrayBuffer(binary.length);
    const bytes = new Uint8Array(buffer);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    byteArrays.push(buffer);
  }
  return new Blob(byteArrays, { type: mimeType || 'application/octet-stream' });
}

function openMediaIdb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_DB_NAME, 1);
    req.onupgradeneeded = () => {
      const database = req.result;
      if (!database.objectStoreNames.contains(IDB_STORE_NAME)) {
        database.createObjectStore(IDB_STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IndexedDB unavailable'));
  });
}

async function saveBlobToIdb(key: string, blob: Blob): Promise<void> {
  const database = await openMediaIdb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = database.transaction(IDB_STORE_NAME, 'readwrite');
      tx.objectStore(IDB_STORE_NAME).put(blob, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Failed to store local file'));
    });
  } finally {
    database.close();
  }
}

async function getBlobFromIdb(key: string): Promise<Blob | null> {
  const database = await openMediaIdb();
  try {
    return await new Promise<Blob | null>((resolve, reject) => {
      const tx = database.transaction(IDB_STORE_NAME, 'readonly');
      const req = tx.objectStore(IDB_STORE_NAME).get(key);
      req.onsuccess = () => resolve((req.result as Blob) || null);
      req.onerror = () => reject(req.error || new Error('Failed to load local file'));
    });
  } finally {
    database.close();
  }
}

async function deleteBlobFromIdb(key: string): Promise<void> {
  const database = await openMediaIdb();
  try {
    await new Promise<void>((resolve) => {
      const tx = database.transaction(IDB_STORE_NAME, 'readwrite');
      tx.objectStore(IDB_STORE_NAME).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } finally {
    database.close();
  }
}

async function uploadChunkedToFirestore(
  workspaceId: string,
  fileId: string,
  file: File,
  mimeType: string,
  onProgress?: (pct: number) => void
): Promise<UploadResult> {
  if (!db) throw new Error('Firestore not initialized');
  const buf = await file.arrayBuffer();
  const base64 = arrayBufferToBase64(buf);
  const chunkChars = 520_000;
  const totalChunks = Math.ceil(base64.length / chunkChars);

  for (let i = 0; i < totalChunks; i += 1) {
    const slice = base64.slice(i * chunkChars, (i + 1) * chunkChars);
    await setDoc(doc(db, 'workspaces', workspaceId, 'fileChunks', `${fileId}_p${i}`), {
      data: slice,
      index: i,
    });
    onProgress?.(Math.round(((i + 1) / (totalChunks + 1)) * 100));
  }

  await setDoc(doc(db, 'workspaces', workspaceId, 'fileChunks', `${fileId}_meta`), {
    count: totalChunks,
    mimeType,
    name: file.name,
    size: file.size,
    createdAtMs: Date.now(),
  });
  onProgress?.(100);

  return {
    url: `fschunk://${workspaceId}/${fileId}`,
    storagePath: `fschunk:${workspaceId}:${fileId}:${totalChunks}`,
  };
}

async function compressImageToDataUrl(file: File, maxChars = 260_000): Promise<string> {
  const objUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Unable to decode image file.'));
      el.src = objUrl;
    });

    const maxDimensions = [1600, 1280, 1024, 800];
    const qualities = [0.84, 0.72, 0.58, 0.44];

    for (const maxDim of maxDimensions) {
      const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
      const width = Math.max(1, Math.round(img.naturalWidth * scale));
      const height = Math.max(1, Math.round(img.naturalHeight * scale));

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) break;
      ctx.drawImage(img, 0, 0, width, height);

      for (const quality of qualities) {
        const dataUrl = canvas.toDataURL('image/jpeg', quality);
        if (dataUrl.length <= maxChars) {
          return dataUrl;
        }
      }
    }

    return await fileToDataUrl(file);
  } finally {
    URL.revokeObjectURL(objUrl);
  }
}

function isStorageBucketUnavailable(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = String((err as { code?: unknown }).code || '');
  return (
    code === 'storage/unknown' ||
    code === 'storage/bucket-not-found' ||
    code === 'storage/project-not-found' ||
    code === 'storage/retry-limit-exceeded'
  );
}

export async function resolveMediaUrl(url?: string): Promise<string | undefined> {
  if (!url) return undefined;
  if (!url.startsWith('fschunk://') && !url.startsWith('idb://')) {
    return url;
  }

  const cached = resolvedUrlCache.get(url);
  if (cached) return cached;

  if (url.startsWith('idb://')) {
    const key = url.slice('idb://'.length);
    const blob = await getBlobFromIdb(key);
    if (!blob) return undefined;
    const objUrl = URL.createObjectURL(blob);
    resolvedUrlCache.set(url, objUrl);
    return objUrl;
  }

  const firestore = db;
  if (url.startsWith('fschunk://') && firestore) {
    const rest = url.slice('fschunk://'.length);
    const [workspaceId, fileId] = rest.split('/');
    if (!workspaceId || !fileId) return undefined;

    const metaSnap = await getDoc(
      doc(firestore, 'workspaces', workspaceId, 'fileChunks', `${fileId}_meta`)
    );
    if (!metaSnap.exists()) return undefined;
    const meta = metaSnap.data() as { count: number; mimeType: string };
    const partSnaps = await Promise.all(
      Array.from({ length: meta.count }, (_, idx) =>
        getDoc(doc(firestore, 'workspaces', workspaceId, 'fileChunks', `${fileId}_p${idx}`))
      )
    );
    const parts = partSnaps.map((s) => String(s.data()?.data || ''));
    const blob = base64ToBlob(parts, meta.mimeType);
    const objUrl = URL.createObjectURL(blob);
    resolvedUrlCache.set(url, objUrl);
    return objUrl;
  }

  return url;
}

export async function uploadUserFile(params: {
  uid: string; // workspaceId (shared Admin Firebase workspace)
  folder: 'lockscreens' | 'assets' | 'motivation';
  file: File;
  fileNamePrefix?: string;
  maxInlineChars?: number;
  onProgress?: (pct: number) => void;
}): Promise<UploadResult> {
  const {
    uid,
    folder,
    file,
    fileNamePrefix = 'file',
    maxInlineChars = 260_000,
    onProgress,
  } = params;
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const fileId = `${fileNamePrefix}_${Date.now()}_${safeName}`;
  const storagePath = `workspaces/${uid}/${folder}/${fileId}`;
  const contentType = inferMimeType(file);

  const fallbackStore = async (): Promise<UploadResult> => {
    if (contentType.startsWith('image/')) {
      onProgress?.(100);
      const compressed = await compressImageToDataUrl(file, maxInlineChars);
      if (compressed.length <= Math.max(maxInlineChars, 450_000)) {
        return {
          url: compressed,
          storagePath: `inline:firestore-image:${safeName}`,
        };
      }
    }

    if (file.size <= 650 * 1024) {
      onProgress?.(100);
      return {
        url: await fileToDataUrl(file),
        storagePath: `inline:firestore-file:${safeName}`,
      };
    }

    // Large MP3 / PDF fallback: 1) Chunk into Firestore (syncs across devices/accounts)
    if (db && file.size <= 25 * 1024 * 1024) {
      try {
        return await uploadChunkedToFirestore(uid, fileId, file, contentType, onProgress);
      } catch {
        // Fallback to local IndexedDB if firestore.rules hasn't published fileChunks yet
      }
    }

    // 2) Store directly in Browser IndexedDB so playback/preview works immediately without Blaze
    const idbKey = `${uid}_${folder}_${fileId}`;
    await saveBlobToIdb(idbKey, file);
    onProgress?.(100);
    return {
      url: `idb://${idbKey}`,
      storagePath: `idb:${idbKey}`,
    };
  };

  if (!storage) {
    return fallbackStore();
  }

  const storageRef = ref(storage, storagePath);

  try {
    const task = uploadBytesResumable(storageRef, file, { contentType });

    await new Promise<void>((resolve, reject) => {
      task.on(
        'state_changed',
        (snap) => {
          if (snap.totalBytes > 0) {
            onProgress?.(Math.round((snap.bytesTransferred / snap.totalBytes) * 100));
          }
        },
        (err) => reject(err),
        () => resolve()
      );
    });

    const url = await getDownloadURL(storageRef);
    return { url, storagePath };
  } catch (resumableErr) {
    // Retry once via simple uploadBytes in case resumable upload headers were blocked by CORS
    try {
      await uploadBytes(storageRef, file, { contentType });
      onProgress?.(100);
      const url = await getDownloadURL(storageRef);
      return { url, storagePath };
    } catch (uploadErr) {
      if (isStorageBucketUnavailable(uploadErr) || isStorageBucketUnavailable(resumableErr)) {
        return fallbackStore();
      }
      throw uploadErr;
    }
  }
}

export async function deleteUserStorageFile(storagePath?: string | null): Promise<void> {
  if (!storagePath || storagePath.startsWith('inline:')) return;

  if (storagePath.startsWith('idb:')) {
    const key = storagePath.slice('idb:'.length);
    await deleteBlobFromIdb(key);
    return;
  }

  const firestore = db;
  if (storagePath.startsWith('fschunk:') && firestore) {
    const [, workspaceId, fileId, countStr] = storagePath.split(':');
    const count = Number(countStr) || 0;
    try {
      await deleteDoc(
        doc(firestore, 'workspaces', workspaceId, 'fileChunks', `${fileId}_meta`)
      );
      await Promise.all(
        Array.from({ length: count }, (_, idx) =>
          deleteDoc(
            doc(firestore, 'workspaces', workspaceId, 'fileChunks', `${fileId}_p${idx}`)
          )
        )
      );
    } catch {
      // Ignore cleanup errors
    }
    return;
  }

  if (!storage) return;
  try {
    await deleteObject(ref(storage, storagePath));
  } catch {
    // Ignore if already deleted
  }
}
