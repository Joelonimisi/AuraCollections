import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { callerIsAdmin, serverDb, verifyCaller } from './api/_lib/serverDb.js';
import { cancelOrder } from './api/_lib/cancel.js';
import { httpError, statusOf } from './api/_lib/http.js';
import { completePaidOrder } from './api/_lib/orders.js';
import {
  fetchVerifiedTransaction,
  initializePaystackTransaction,
  type InitializePaystackInput,
  verifyPaystackTransaction,
} from './api/_lib/paystack.js';
import { getPaystackPublicStatus } from './api/_lib/paystackStatus.js';
import { getPaystackSecretKey } from './api/_lib/paystack.js';
import { verifyPaystackSignature } from './api/_lib/webhook.js';
import { fetchMediaAssetBinary } from './api/_lib/media.js';

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  // Webhook needs the raw body for HMAC verification — register before JSON.
  app.post('/api/paystack/webhook', express.raw({ type: '*/*', limit: '256kb' }), async (req, res) => {
    const rawBody = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : '';
    const signature = req.headers['x-paystack-signature'];
    if (!verifyPaystackSignature(rawBody, typeof signature === 'string' ? signature : undefined, getPaystackSecretKey())) {
      res.status(401).json({ error: 'Invalid signature' });
      return;
    }
    let event: { event?: string; data?: { reference?: string } };
    try { event = JSON.parse(rawBody); } catch { res.status(400).json({ error: 'Invalid JSON' }); return; }
    if (event.event !== 'charge.success' || !event.data?.reference) {
      res.status(200).json({ received: true, ignored: true });
      return;
    }
    try {
      const tx = await fetchVerifiedTransaction(event.data.reference);
      await completePaidOrder(serverDb(), {
        reference: tx.reference, channel: tx.channel,
        metadata: tx.metadata, customerEmail: tx.customerEmail,
      });
      res.status(200).json({ received: true });
    } catch (err) {
      const code = statusOf(err);
      if (code >= 400 && code < 500) { res.status(200).json({ received: true, completable: false }); return; }
      res.status(500).json({ error: 'Webhook processing failed' });
    }
  });
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/media', async (req, res) => {
    try {
      const id = typeof req.query.id === 'string' ? req.query.id : '';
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
  });

  app.get('/api/paystack/config', (_req, res) => {
    res.status(200).json(getPaystackPublicStatus());
  });

  app.post('/api/paystack/initialize', async (req, res) => {
    try {
      const caller = await verifyCaller(req.headers.authorization, { requireVerified: true });
      const hostHeader = req.headers.host;

      const result = await initializePaystackTransaction({
        caller,
        input: (req.body || {}) as InitializePaystackInput,
        requestHost: typeof hostHeader === 'string' ? hostHeader : undefined,
      });
      res.status(200).json(result);
    } catch (err) {
      const statusCode = statusOf(err);
      const message = err instanceof Error ? err.message : 'Unable to initialize Paystack payment.';
      res.status(statusCode).json({ error: message });
    }
  });

  app.post('/api/paystack/verify', async (req, res) => {
    try {
      const caller = await verifyCaller(req.headers.authorization, { requireVerified: true });
      const body = (req.body || {}) as { reference?: string };
      const result = await verifyPaystackTransaction({
        caller,
        reference: String(body.reference || ''),
      });
      res.status(200).json(result);
    } catch (err) {
      const statusCode = statusOf(err);
      const message = err instanceof Error ? err.message : 'Unable to verify Paystack payment.';
      res.status(statusCode).json({ error: message });
    }
  });

  app.post('/api/orders/complete', async (req, res) => {
    try {
      const caller = await verifyCaller(req.headers.authorization, { requireVerified: true });
      const tx = await fetchVerifiedTransaction(String(req.body?.reference || ''));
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
      const message = err instanceof Error ? err.message : 'Unable to complete order.';
      res.status(statusOf(err)).json({ error: message });
    }
  });

  app.post('/api/orders/cancel', async (req, res) => {
    try {
      const caller = await verifyCaller(req.headers.authorization, { requireVerified: true });
      const result = await cancelOrder(serverDb(), {
        caller,
        callerIsAdmin: await callerIsAdmin(caller),
        orderId: String(req.body?.orderId || ''),
      });
      res.status(200).json(result);
    } catch (err) {
      res.status(statusOf(err)).json({ error: err instanceof Error ? err.message : 'Unable to cancel order.' });
    }
  });

  const isProduction = process.env.NODE_ENV === 'production';

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`Aura server listening on port ${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
