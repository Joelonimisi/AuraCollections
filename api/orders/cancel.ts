import type { IncomingMessage, ServerResponse } from 'node:http';
import { callerIsAdmin, serverDb, verifyCaller } from '../_lib/serverDb.js';
import { cancelOrder } from '../_lib/cancel.js';
import { clientIp, rateLimit, statusOf } from '../_lib/http.js';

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

// Server-side cancellation: restock-once + loyalty reversal in a transaction,
// then Paystack refund when paid. Replaces the old status-flip client write.
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') { res.status(405).json({ error: 'Method not allowed' }); return; }
  try {
    const caller = await verifyCaller(authHeader(req), { requireVerified: true });
    rateLimit(`cancel:${caller.uid}:${clientIp(req.headers)}`, 10);
    const body = parseBody<{ orderId?: string }>(req);
    const result = await cancelOrder(serverDb(), {
      caller,
      callerIsAdmin: await callerIsAdmin(caller),
      orderId: String(body.orderId || ''),
    });
    res.status(200).json(result);
  } catch (err) {
    res.status(statusOf(err)).json({ error: err instanceof Error ? err.message : 'Unable to cancel order.' });
  }
}
