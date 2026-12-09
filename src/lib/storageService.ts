import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import { StorageMediaAsset } from '../types/aura';
import { auth, db, handleFirestoreError, OperationType } from './firebase';

const MAX_INPUT_BYTES = 12 * 1024 * 1024;
const MAX_DIMENSION = 1000;
const MAX_ENCODED_DATA_URL_LEN = 750000;
const MAX_ENCODED_BYTES = 600000;

export type UploadFramingMode = 'fit-square' | 'fit-portrait' | 'original';
export type UploadBackdropTone = 'studio' | 'white';

export interface UploadImageOptions {
  framing?: UploadFramingMode;
  backdrop?: UploadBackdropTone;
  onProgress?: (pct: number) => void;
}

function sanitizeFilename(name: string): string {
  const cleaned = name
    .toLowerCase()
    .replace(/[^a-z0-9.\-_]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  return cleaned || `asset-${Date.now()}.webp`;
}

function estimateBase64Bytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx < 0) return 0;
  const b64 = dataUrl.slice(commaIdx + 1);
  return Math.floor((b64.length * 3) / 4);
}

async function loadImageElement(file: File): Promise<{
  source: CanvasImageSource;
  width: number;
  height: number;
  cleanup: () => void;
}> {
  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(file);
    return {
      source: bitmap,
      width: bitmap.width,
      height: bitmap.height,
      cleanup: () => bitmap.close(),
    };
  }

  const objectUrl = URL.createObjectURL(file);
  const img = new Image();
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error('Could not read the selected image file.'));
    img.src = objectUrl;
  });

  return {
    source: img,
    width: img.naturalWidth,
    height: img.naturalHeight,
    cleanup: () => URL.revokeObjectURL(objectUrl),
  };
}

function renderFramedCanvas(
  source: CanvasImageSource,
  srcWidth: number,
  srcHeight: number,
  maxDim: number,
  framing: UploadFramingMode,
  backdrop: UploadBackdropTone
): { canvas: HTMLCanvasElement; width: number; height: number } {
  const canvas = document.createElement('canvas');
  let width: number;
  let height: number;

  if (framing === 'fit-square') {
    width = maxDim;
    height = maxDim;
  } else if (framing === 'fit-portrait') {
    // 4:5 editorial apparel portrait ratio (800x1000 at maxDim 1000)
    height = maxDim;
    width = Math.max(1, Math.round(maxDim * 0.8));
  } else {
    const scale = Math.min(1, maxDim / Math.max(srcWidth, srcHeight));
    width = Math.max(1, Math.round(srcWidth * scale));
    height = Math.max(1, Math.round(srcHeight * scale));
  }

  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Image processing is not supported in this browser.');
  }

  // Fill studio background so PNG transparency or contain margins never appear black
  ctx.fillStyle = backdrop === 'white' ? '#FFFFFF' : '#F3F5F7';
  ctx.fillRect(0, 0, width, height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  if (framing === 'original') {
    ctx.drawImage(source, 0, 0, width, height);
  } else {
    // Contain-fit entire image inside canvas so zero edges are cropped
    const containScale = Math.min(width / srcWidth, height / srcHeight);
    const drawW = Math.max(1, Math.round(srcWidth * containScale));
    const drawH = Math.max(1, Math.round(srcHeight * containScale));
    const offsetX = Math.round((width - drawW) / 2);
    const offsetY = Math.round((height - drawH) / 2);
    ctx.drawImage(source, offsetX, offsetY, drawW, drawH);
  }

  return { canvas, width, height };
}

async function optimizeImageForFirestore(
  file: File,
  framing: UploadFramingMode,
  backdrop: UploadBackdropTone
): Promise<{
  dataUrl: string;
  mimeType: 'image/webp' | 'image/jpeg';
  width: number;
  height: number;
  sizeBytes: number;
}> {
  const loaded = await loadImageElement(file);
  try {
    const maxDims = [MAX_DIMENSION, 800];
    const qualities = [0.84, 0.72, 0.58, 0.45];

    for (const maxDim of maxDims) {
      const { canvas, width, height } = renderFramedCanvas(
        loaded.source,
        loaded.width,
        loaded.height,
        maxDim,
        framing,
        backdrop
      );

      for (const q of qualities) {
        let dataUrl = canvas.toDataURL('image/webp', q);
        let mimeType: 'image/webp' | 'image/jpeg' = 'image/webp';
        if (!dataUrl.startsWith('data:image/webp;base64,')) {
          dataUrl = canvas.toDataURL('image/jpeg', q);
          mimeType = 'image/jpeg';
        }
        const sizeBytes = estimateBase64Bytes(dataUrl);
        if (dataUrl.length <= MAX_ENCODED_DATA_URL_LEN && sizeBytes <= MAX_ENCODED_BYTES) {
          return { dataUrl, mimeType, width, height, sizeBytes };
        }
      }
    }

    throw new Error(
      'Image remains too complex after optimization. Please choose a smaller photo or paste an image URL.'
    );
  } finally {
    loaded.cleanup();
  }
}

export async function listCatalogImages(): Promise<StorageMediaAsset[]> {
  const path = 'mediaAssets';
  try {
    const snap = await getDocs(
      query(collection(db, path), orderBy('createdAt', 'desc'), limit(40))
    );
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        fullPath: d.id,
        name: String(data.name || d.id),
        url: `/api/media?id=${encodeURIComponent(d.id)}`,
        previewUrl: typeof data.dataUrl === 'string' ? data.dataUrl : undefined,
        sizeBytes: typeof data.sizeBytes === 'number' ? data.sizeBytes : undefined,
        width: typeof data.width === 'number' ? data.width : undefined,
        height: typeof data.height === 'number' ? data.height : undefined,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function uploadCatalogImage(
  file: File,
  optionsOrProgress?: UploadImageOptions | ((pct: number) => void)
): Promise<StorageMediaAsset> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Only image files (PNG, JPG, WebP) can be uploaded.');
  }
  if (file.size > MAX_INPUT_BYTES) {
    throw new Error('Source image file must be under 12 MB.');
  }

  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Sign in as store administrator to upload images.');
  }

  const options: UploadImageOptions =
    typeof optionsOrProgress === 'function'
      ? { onProgress: optionsOrProgress }
      : optionsOrProgress ?? {};

  const framing: UploadFramingMode = options.framing ?? 'fit-square';
  const backdrop: UploadBackdropTone = options.backdrop ?? 'studio';
  const onProgress = options.onProgress;

  onProgress?.(20);
  const optimized = await optimizeImageForFirestore(file, framing, backdrop);
  onProgress?.(65);

  const assetId = `img_${Date.now()}_${Math.floor(1000 + Math.random() * 9000)}`;
  const safeName = sanitizeFilename(file.name);
  const path = `mediaAssets/${assetId}`;

  try {
    await setDoc(doc(db, 'mediaAssets', assetId), {
      name: safeName,
      mimeType: optimized.mimeType,
      dataUrl: optimized.dataUrl,
      width: optimized.width,
      height: optimized.height,
      sizeBytes: optimized.sizeBytes,
      uploadedBy: currentUser.uid,
      createdAt: serverTimestamp(),
    });
    onProgress?.(100);
    return {
      fullPath: assetId,
      name: safeName,
      url: `/api/media?id=${encodeURIComponent(assetId)}`,
      previewUrl: optimized.dataUrl,
      sizeBytes: optimized.sizeBytes,
      width: optimized.width,
      height: optimized.height,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteCatalogImage(assetId: string): Promise<void> {
  const path = `mediaAssets/${assetId}`;
  try {
    await deleteDoc(doc(db, 'mediaAssets', assetId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
