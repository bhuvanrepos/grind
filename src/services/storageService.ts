import {
  deleteObject,
  getDownloadURL,
  ref,
  uploadBytes,
  uploadBytesResumable,
} from 'firebase/storage';
import { storage } from '../lib/firebase';

export interface UploadResult {
  url: string;
  storagePath: string;
}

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
  const storagePath = `workspaces/${uid}/${folder}/${fileNamePrefix}_${Date.now()}_${safeName}`;
  const contentType = inferMimeType(file);

  if (!storage) {
    onProgress?.(100);
    if (contentType.startsWith('image/')) {
      return {
        url: await compressImageToDataUrl(file, maxInlineChars),
        storagePath: `inline:firestore-image:${safeName}`,
      };
    }
    return {
      url: await fileToDataUrl(file),
      storagePath: `inline:firestore-file:${safeName}`,
    };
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
        // Fallback for images: compress cleanly to fit Firestore (syncs across all devices & 7 accounts)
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

        // Small non-image files (<= 650 KB) can also store directly in Firestore
        if (file.size <= 650 * 1024) {
          onProgress?.(100);
          return {
            url: await fileToDataUrl(file),
            storagePath: `inline:firestore-file:${safeName}`,
          };
        }

        throw new Error(
          'Firebase Storage bucket is not active yet (storage/unknown). Open Firebase Console -> Build -> Storage -> Get started and publish storage.rules to upload large MP3 or PDF files. Images upload automatically via Firestore.'
        );
      }

      throw uploadErr;
    }
  }
}

export async function deleteUserStorageFile(storagePath?: string | null): Promise<void> {
  if (!storage || !storagePath || storagePath.startsWith('inline:')) return;
  try {
    await deleteObject(ref(storage, storagePath));
  } catch {
    // Ignore if already deleted
  }
}
