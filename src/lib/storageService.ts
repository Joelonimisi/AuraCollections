import {
  deleteObject,
  getDownloadURL,
  listAll,
  ref,
  uploadBytesResumable,
} from 'firebase/storage';
import { StorageMediaAsset } from '../types/aura';
import { storage } from './firebase';

const CATALOG_FOLDER = 'catalog-images';
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

function sanitizeFilename(name: string): string {
  const cleaned = name
    .toLowerCase()
    .replace(/[^a-z0-9.\-_]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || `asset-${Date.now()}.jpg`;
}

export async function listCatalogImages(): Promise<StorageMediaAsset[]> {
  const folderRef = ref(storage, CATALOG_FOLDER);
  const res = await listAll(folderRef);
  const assets = await Promise.all(
    res.items.map(async (itemRef) => {
      const url = await getDownloadURL(itemRef);
      return {
        fullPath: itemRef.fullPath,
        name: itemRef.name,
        url,
      };
    })
  );
  return assets.sort((a, b) => b.name.localeCompare(a.name));
}

export function uploadCatalogImage(
  file: File,
  onProgress?: (pct: number) => void
): Promise<StorageMediaAsset> {
  if (!file.type.startsWith('image/')) {
    return Promise.reject(new Error('Only image files (PNG, JPG, WebP) can be uploaded.'));
  }
  if (file.size > MAX_IMAGE_BYTES) {
    return Promise.reject(new Error('Image size must be under 5 MB.'));
  }

  const safeName = `${Date.now()}_${sanitizeFilename(file.name)}`;
  const fullPath = `${CATALOG_FOLDER}/${safeName}`;
  const storageRef = ref(storage, fullPath);

  return new Promise((resolve, reject) => {
    const task = uploadBytesResumable(storageRef, file, {
      contentType: file.type,
    });

    task.on(
      'state_changed',
      (snap) => {
        if (onProgress && snap.totalBytes > 0) {
          onProgress(Math.round((snap.bytesTransferred / snap.totalBytes) * 100));
        }
      },
      (error) => {
        reject(error);
      },
      async () => {
        try {
          const url = await getDownloadURL(task.snapshot.ref);
          resolve({
            fullPath: task.snapshot.ref.fullPath,
            name: task.snapshot.ref.name,
            url,
          });
        } catch (err) {
          reject(err);
        }
      }
    );
  });
}

export async function deleteCatalogImage(fullPath: string): Promise<void> {
  const targetRef = ref(storage, fullPath);
  await deleteObject(targetRef);
}
