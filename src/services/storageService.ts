import {
  deleteObject,
  getDownloadURL,
  ref,
  uploadBytesResumable,
} from 'firebase/storage';
import { storage } from '../lib/firebase';

export interface UploadResult {
  url: string;
  storagePath: string;
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}

export async function uploadUserFile(params: {
  uid: string; // workspaceId (shared Admin Firebase workspace)
  folder: 'lockscreens' | 'assets' | 'motivation';
  file: File;
  fileNamePrefix?: string;
  onProgress?: (pct: number) => void;
}): Promise<UploadResult> {
  const { uid, folder, file, fileNamePrefix = 'file', onProgress } = params;
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const storagePath = `workspaces/${uid}/${folder}/${fileNamePrefix}_${Date.now()}_${safeName}`;

  if (!storage) {
    onProgress?.(100);
    const dataUrl = await fileToDataUrl(file);
    return { url: dataUrl, storagePath };
  }

  const storageRef = ref(storage, storagePath);
  const task = uploadBytesResumable(storageRef, file, {
    contentType: file.type || undefined,
  });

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
}

export async function deleteUserStorageFile(storagePath?: string | null): Promise<void> {
  if (!storage || !storagePath) return;
  try {
    await deleteObject(ref(storage, storagePath));
  } catch {
    // Ignore if already deleted
  }
}
