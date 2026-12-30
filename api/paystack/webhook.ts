import type { IncomingMessage, ServerResponse } from 'node:http';
import { serverDb } from '../_lib/serverDb.js';
import { statusOf } from '../_lib/http.js';
import { completePaidOrder } from '../_lib/orders.js';
import { fetchVerifiedTransaction, getPaystackSecretKey } from '../_lib/paystack.js';
import { verifyPaystackSignature } from '../_lib/webhook.js';

interface VercelResponse extends ServerResponse {
  status: (code: number) => VercelResponse;
  json: (body: unknown) => void;
}

// Raw body is required for HMAC verification.
export const config = { api: { bodyParser: false } };

async function readRawBody(req: IncomingMessage & { body?: unknown }): Promise<string> {
  if (typeof req.body === 'string') return req.body;
  if (Buffer.isBuffer(req.body)) return req.body.toString('utf8');
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  if (chunks.length > 0) return Buffer.concat(chunks).toString('utf8');
  return req.body ? JSON.stringify(req.body) : '';
}

/**
 * Paystack webhook. charge.success completes the order idempotently from
 * the server-set initialize metadata, so a closed browser after payment
 * still produces exactly one order. Unknown events are acknowledged.
 */
export default async function handler(
  req: IncomingMessage & { body?: unknown },
  res: VercelResponse
) {
  if (req.method !== 'POST') { res.status(405).json({ error: 'Method not allowed' }); return; }
  const rawBody = await readRawBody(req);
  const signature = req.headers['x-paystack-signature'];
  if (!verifyPaystackSignature(rawBody, typeof signature === 'string' ? signature : undefined, getPaystackSecretKey())) {
    res.status(401).json({ error: 'Invalid signature' });
    return;
  }
  let event: { event?: string; data?: { reference?: string } };
  try {
    event = JSON.parse(rawBody) as typeof event;
  } catch {
    res.status(400).json({ error: 'Invalid JSON' });
    return;
  }
  if (event.event !== 'charge.success' || !event.data?.reference) {
    res.status(200).json({ received: true, ignored: true });
    return;
  }
  try {
    const tx = await fetchVerifiedTransaction(event.data.reference);
    await completePaidOrder(serverDb(), {
      reference: tx.reference,
      channel: tx.channel,
      metadata: tx.metadata,
      customerEmail: tx.customerEmail,
    });
    res.status(200).json({ received: true });
  } catch (err) {
    const code = statusOf(err);
    // Permanent (4xx) problems won't heal on retry — acknowledge so Paystack
    // stops; transient failures return 500 so Paystack retries delivery.
    if (code >= 400 && code < 500) {
      console.error('Webhook charge.success not completable:', err instanceof Error ? err.message : err);
      res.status(200).json({ received: true, completable: false });
      return;
    }
    res.status(500).json({ error: 'Webhook processing failed' });
  }
}
