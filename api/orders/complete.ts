import type { IncomingMessage, ServerResponse } from 'node:http';
import { serverDb, verifyCaller } from '../_lib/serverDb.js';
import { clientIp, httpError, rateLimit, statusOf } from '../_lib/http.js';
import { completePaidOrder } from '../_lib/orders.js';
import { fetchVerifiedTransaction } from '../_lib/paystack.js';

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

// Server-side order completion: verifies the Paystack transaction (exact
// amount + currency), then creates the order exactly once in a server-user
// Firestore REST transaction. Replaces the old client-trusted Firestore order writes.
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') { res.status(405).json({ error: 'Method not allowed' }); return; }
  try {
    const caller = await verifyCaller(authHeader(req), { requireVerified: true });
    rateLimit(`complete:${caller.uid}:${clientIp(req.headers)}`, 20);
    const body = parseBody<{ reference?: string }>(req);
    const tx = await fetchVerifiedTransaction(String(body.reference || ''));
    if (tx.metadata.userId !== caller.uid) {
      throw httpError(403, 'Payment reference does not belong to the signed-in account.');
    }
    const result = await completePaidOrder(serverDb(), {
      reference: tx.reference,
      channel: tx.channel,
      metadata: tx.metadata,
      customerEmail: caller.email,
    });
    res.status(200).json(result);
  } catch (err) {
    res.status(statusOf(err)).json({ error: err instanceof Error ? err.message : 'Unable to complete order.' });
  }
}
