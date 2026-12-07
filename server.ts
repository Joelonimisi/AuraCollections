import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import {
  getPaystackPublicStatus,
  initializePaystackTransaction,
  type InitializePaystackInput,
  type PaystackServerError,
  verifyFirebaseCaller,
  verifyPaystackTransaction,
} from './api/_lib/paystack.ts';
import { fetchMediaAssetBinary } from './api/_lib/media.ts';

async function startServer() {
  const app = express();
  app.set('trust proxy', true);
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
      const caller = await verifyFirebaseCaller(req.headers.authorization);
      const forwardedHost = req.headers['x-forwarded-host'];
      const hostHeader = Array.isArray(forwardedHost)
        ? forwardedHost[0]
        : forwardedHost || req.headers.host;

      const result = await initializePaystackTransaction({
        caller,
        input: (req.body || {}) as InitializePaystackInput,
        requestHost: typeof hostHeader === 'string' ? hostHeader : undefined,
      });
      res.status(200).json(result);
    } catch (err) {
      const statusCode = (err as PaystackServerError)?.statusCode || 500;
      const message = err instanceof Error ? err.message : 'Unable to initialize Paystack payment.';
      res.status(statusCode).json({ error: message });
    }
  });

  app.post('/api/paystack/verify', async (req, res) => {
    try {
      const caller = await verifyFirebaseCaller(req.headers.authorization);
      const body = (req.body || {}) as { reference?: string };
      const result = await verifyPaystackTransaction({
        caller,
        reference: String(body.reference || ''),
      });
      res.status(200).json(result);
    } catch (err) {
      const statusCode = (err as PaystackServerError)?.statusCode || 500;
      const message = err instanceof Error ? err.message : 'Unable to verify Paystack payment.';
      res.status(statusCode).json({ error: message });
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
