import fs from 'node:fs';
import path from 'node:path';

interface FirebaseAppletConfig {
  projectId: string;
  firestoreDatabaseId?: string;
}

const VALID_ASSET_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;
const DATA_URL_RE = /^data:(image\/(?:webp|jpeg|png));base64,([A-Za-z0-9+/=]+)$/;

let cachedConfig: FirebaseAppletConfig | null = null;

function getFirebaseConfig(): FirebaseAppletConfig {
  if (cachedConfig) return cachedConfig;
  const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  cachedConfig = JSON.parse(fs.readFileSync(configPath, 'utf8')) as FirebaseAppletConfig;
  return cachedConfig;
}

export async function fetchMediaAssetBinary(assetId: string): Promise<{
  buffer: Buffer;
  mimeType: string;
} | null> {
  const cleanId = String(assetId || '').trim();
  if (!VALID_ASSET_ID_RE.test(cleanId)) {
    return null;
  }

  const { projectId, firestoreDatabaseId } = getFirebaseConfig();
  const dbId = firestoreDatabaseId || '(default)';
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    projectId
  )}/databases/${encodeURIComponent(dbId)}/documents/mediaAssets/${encodeURIComponent(cleanId)}`;

  const res = await fetch(url);
  if (res.status === 404 || !res.ok) {
    return null;
  }

  const payload = (await res.json()) as {
    fields?: {
      dataUrl?: { stringValue?: string };
      mimeType?: { stringValue?: string };
    };
  };

  const dataUrl = payload.fields?.dataUrl?.stringValue || '';
  const match = DATA_URL_RE.exec(dataUrl);
  if (!match) {
    return null;
  }

  const mimeType = match[1];
  const base64Body = match[2];
  return {
    mimeType,
    buffer: Buffer.from(base64Body, 'base64'),
  };
}
