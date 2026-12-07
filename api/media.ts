import type { IncomingMessage, ServerResponse } from 'node:http';
import { fetchMediaAssetBinary } from './_lib/media.ts';

interface VercelResponse extends ServerResponse {
  status: (code: number) => VercelResponse;
  send: (body: Buffer | string) => void;
  json: (body: unknown) => void;
}

export default async function handler(req: IncomingMessage, res: VercelResponse) {
  if (req.method !== 'GET') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  try {
    const parsedUrl = new URL(req.url || '/', 'http://localhost');
    const id = parsedUrl.searchParams.get('id') || '';
    const media = await fetchMediaAssetBinary(id);

    if (!media) {
      res.status(404).json({ error: 'Image asset not found' });
      return;
    }

    res.setHeader('Content-Type', media.mimeType);
    res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=31536000, immutable');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.status(200).send(media.buffer);
  } catch {
    res.status(500).json({ error: 'Unable to load image asset' });
  }
}
