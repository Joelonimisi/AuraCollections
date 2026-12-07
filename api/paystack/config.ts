import type { IncomingMessage, ServerResponse } from 'node:http';
import { getPaystackPublicStatus } from '../_lib/paystack.ts';

interface VercelResponse extends ServerResponse {
  status: (code: number) => VercelResponse;
  json: (body: unknown) => void;
}

export default function handler(req: IncomingMessage, res: VercelResponse) {
  if (req.method !== 'GET') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }
  res.status(200).json(getPaystackPublicStatus());
}
