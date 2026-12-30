import type { IncomingMessage, ServerResponse } from 'node:http';
import { verifyCaller } from '../_lib/serverDb.js';
import { clientIp, rateLimit, statusOf } from '../_lib/http.js';
import { verifyPaystackTransaction } from '../_lib/paystack.js';

interface VercelRequest extends IncomingMessage { body?: unknown }
interface VercelResponse extends ServerResponse {
  status: (code: number) => VercelResponse;
  json: (body: unknown) => void;
}
function parseBody<T>(req: VercelRequest): T {
  return (typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {}) as T;
}
function authHeader(req: VercelRequest): string | undefined {
  return typeof req.headers.authorization === 'string' ? req.headers.authorization : undefined;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') { res.status(405).json({ error: 'Method not allowed' }); return; }
  try {
    const caller = await verifyCaller(authHeader(req), { requireVerified: true });
    rateLimit(`verify:${caller.uid}:${clientIp(req.headers)}`, 20);
    const body = parseBody<{ reference?: string }>(req);
    const result = await verifyPaystackTransaction({ caller, reference: String(body.reference || '') });
    res.status(200).json(result);
  } catch (err) {
    res.status(statusOf(err)).json({ error: err instanceof Error ? err.message : 'Unable to verify payment.' });
  }
}
