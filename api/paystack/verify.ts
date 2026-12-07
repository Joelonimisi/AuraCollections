import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  type PaystackServerError,
  verifyFirebaseCaller,
  verifyPaystackTransaction,
} from '../_lib/paystack.ts';

interface VercelRequest extends IncomingMessage {
  body?: unknown;
}

interface VercelResponse extends ServerResponse {
  status: (code: number) => VercelResponse;
  json: (body: unknown) => void;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  try {
    const authHeader =
      typeof req.headers.authorization === 'string' ? req.headers.authorization : undefined;
    const caller = await verifyFirebaseCaller(authHeader);

    const body =
      typeof req.body === 'string'
        ? (JSON.parse(req.body) as { reference?: string })
        : ((req.body || {}) as { reference?: string });

    const result = await verifyPaystackTransaction({
      caller,
      reference: String(body.reference || ''),
    });

    res.status(200).json(result);
  } catch (err) {
    const statusCode = (err as PaystackServerError)?.statusCode || 500;
    const message = err instanceof Error ? err.message : 'Unable to verify payment.';
    res.status(statusCode).json({ error: message });
  }
}
