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

async function compressImageToBlob(file: File, maxBytes = 320_000): Promise<Blob> {
  const objUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Unable to decode image file.'));
      el.src = objUrl;
    });

    const maxDimensions = [1600, 1280, 1024, 768];
    const qualities = [0.85, 0.72, 0.58, 0.45];

    let lastBlob: Blob | null = null;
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
        const blob = await new Promise<Blob | null>((res) =>
          canvas.toBlob(res, 'image/jpeg', quality)
        );
        if (blob) {
          lastBlob = blob;
          if (blob.size <= maxBytes) {
            return blob;
          }
        }
      }
    }

    return lastBlob || file;
  } finally {
    URL.revokeObjectURL(objUrl);
  }
}

async function uploadBlobChunkedToFirestore(
  uid: string,
  fileId: string,
  blob: Blob,
  mimeType: string,
  fileName: string,
  scope: 'user' | 'universal' = 'user',
  onProgress?: (pct: number) => void
): Promise<UploadResult> {
  if (!db) throw new Error('Firestore not initialized');
  const buf = await blob.arrayBuffer();
  const base64 = arrayBufferToBase64(buf);
  const chunkChars = 500_000;
  const totalChunks = Math.max(1, Math.ceil(base64.length / chunkChars));

  const chunkRef = (suffix: string) =>
    scope === 'universal'
      ? doc(db!, 'universalFileChunks', `${fileId}_${suffix}`)
      : doc(db!, 'users', uid, 'fileChunks', `${fileId}_${suffix}`);

  for (let i = 0; i < totalChunks; i += 1) {
    const slice = base64.slice(i * chunkChars, (i + 1) * chunkChars);
    await setDoc(chunkRef(`p${i}`), {
      data: slice,
      index: i,
    });
    onProgress?.(Math.round(((i + 1) / (totalChunks + 1)) * 100));
  }

  await setDoc(chunkRef('meta'), {
    count: totalChunks,
    mimeType,
    name: fileName,
    size: blob.size,
    createdAtMs: Date.now(),
  });
  onProgress?.(100);

  if (scope === 'universal') {
    return {
      url: `fschunk://_universal/${fileId}`,
      storagePath: `fschunk:_universal:${fileId}:${totalChunks}`,
    };
  }

  return {
    url: `fschunk://${uid}/${fileId}`,
    storagePath: `fschunk:${uid}:${fileId}:${totalChunks}`,
  };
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
    const [ownerId, fileId] = rest.split('/');
    if (!ownerId || !fileId) return undefined;

    const getChunkDoc = (suffix: string) =>
      ownerId === '_universal'
        ? getDoc(doc(firestore, 'universalFileChunks', `${fileId}_${suffix}`))
        : getDoc(doc(firestore, 'users', ownerId, 'fileChunks', `${fileId}_${suffix}`));

    const metaSnap = await getChunkDoc('meta');
    if (!metaSnap.exists()) return undefined;
    const meta = metaSnap.data() as { count: number; mimeType: string };
    const partSnaps = await Promise.all(
      Array.from({ length: meta.count }, (_, idx) => getChunkDoc(`p${idx}`))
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
  uid: string; // Authenticated user's unique Firebase UID
  folder: 'lockscreens' | 'assets' | 'motivation' | 'universalVault' | 'vault' | 'reports';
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
    onProgress,
  } = params;
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const fileId = `${fileNamePrefix}_${Date.now()}_${safeName}`;
  const isUniversal = folder === 'universalVault';
  const storagePath = isUniversal
    ? `universalVault/${fileId}`
    : `users/${uid}/${folder}/${fileId}`;
  const contentType = inferMimeType(file);

  const fallbackStore = async (): Promise<UploadResult> => {
    const isImg = contentType.startsWith('image/');
    const payloadBlob = isImg ? await compressImageToBlob(file, 320_000) : file;
    const payloadMime = isImg ? 'image/jpeg' : contentType;

    // Tiny files (<= 45 KB) can safely embed inline; everything larger uses chunked storage so main docs never exceed 1 MB
    if (payloadBlob.size <= 45 * 1024 && payloadBlob instanceof File) {
      onProgress?.(100);
      return {
        url: await fileToDataUrl(payloadBlob),
        storagePath: `inline:firestore-file:${safeName}`,
      };
    }

    // 1) Store cleanly in Firestore fileChunks (syncs across all devices while keeping parent doc < 2 KB!)
    if (db && payloadBlob.size <= 25 * 1024 * 1024) {
      try {
        return await uploadBlobChunkedToFirestore(
          uid,
          fileId,
          payloadBlob,
          payloadMime,
          file.name,
          isUniversal ? 'universal' : 'user',
          onProgress
        );
      } catch {
        // Fallback to local IndexedDB if rules aren't updated yet
      }
    }

    // 2) Store directly in Browser IndexedDB
    const idbKey = `${uid}_${folder}_${fileId}`;
    await saveBlobToIdb(idbKey, payloadBlob);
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
    const [, ownerId, fileId, countStr] = storagePath.split(':');
    const count = Number(countStr) || 0;
    const delChunk = (suffix: string) =>
      ownerId === '_universal'
        ? deleteDoc(doc(firestore, 'universalFileChunks', `${fileId}_${suffix}`))
        : deleteDoc(doc(firestore, 'users', ownerId, 'fileChunks', `${fileId}_${suffix}`));

    try {
      await delChunk('meta');
      await Promise.all(Array.from({ length: count }, (_, idx) => delChunk(`p${idx}`)));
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
