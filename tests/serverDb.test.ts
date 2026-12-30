import { describe, expect, it, vi } from 'vitest';
import {
  buildCommitWrites,
  decodeFields,
  encodeFields,
  SERVER_TIMESTAMP,
  ServerTokenManager,
  serverCredentialsFromEnv,
} from '../api/_lib/serverDb';

function jsonResponse(body: unknown, ok = true): Response {
  return {
    ok,
    status: ok ? 200 : 400,
    json: async () => body,
  } as Response;
}

describe('serverCredentialsFromEnv', () => {
  it('requires both email and password', () => {
    expect(serverCredentialsFromEnv({})).toBeNull();
    expect(serverCredentialsFromEnv({ AURA_SERVER_EMAIL: 'a@b.c' })).toBeNull();
    expect(
      serverCredentialsFromEnv({
        AURA_SERVER_EMAIL: ' joelonoruoiza+auraserver@gmail.com ',
        AURA_SERVER_PASSWORD: 'x',
      })
    ).toEqual({ email: 'joelonoruoiza+auraserver@gmail.com', password: 'x' });
  });
});

describe('ServerTokenManager', () => {
  it('signs in once and serves the cached token until near expiry', async () => {
    let now = 1_000_000;
    const fetchFn = vi.fn(async () =>
      jsonResponse({ idToken: 'tok1', refreshToken: 'ref1', expiresIn: '3600' })
    );
    const mgr = new ServerTokenManager({
      apiKey: 'key',
      credentials: () => ({ email: 'a@b.c', password: 'pw' }),
      fetchFn: fetchFn as unknown as typeof fetch,
      now: () => now,
    });
    expect(await mgr.getToken()).toBe('tok1');
    expect(await mgr.getToken()).toBe('tok1');
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(mgr.hasValidCachedToken()).toBe(true);
    now += 3600_000; // past expiry
    expect(mgr.hasValidCachedToken()).toBe(false);
  });

  it('refreshes via securetoken after expiry, falling back to sign-in', async () => {
    let now = 0;
    const calls: string[] = [];
    const fetchFn = vi.fn(async (url: string) => {
      calls.push(String(url));
      if (String(url).includes('signInWithPassword')) {
        return jsonResponse({ idToken: 'tok1', refreshToken: 'ref1', expiresIn: '60' });
      }
      return jsonResponse({ id_token: 'tok2', refresh_token: 'ref2', expires_in: '3600' });
    });
    const mgr = new ServerTokenManager({
      apiKey: 'key',
      credentials: () => ({ email: 'a@b.c', password: 'pw' }),
      fetchFn: fetchFn as unknown as typeof fetch,
      now: () => now,
    });
    expect(await mgr.getToken()).toBe('tok1');
    now += 61_000;
    expect(await mgr.getToken()).toBe('tok2');
    expect(calls[1]).toContain('securetoken.googleapis.com');
  });

  it('503s cleanly when env is unset, without calling fetch', async () => {
    const fetchFn = vi.fn(async () => jsonResponse({}));
    const mgr = new ServerTokenManager({
      apiKey: 'key',
      credentials: () => null,
      fetchFn: fetchFn as unknown as typeof fetch,
    });
    await expect(mgr.getToken()).rejects.toMatchObject({ statusCode: 503 });
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('dedupes concurrent token requests', async () => {
    const fetchFn = vi.fn(async () =>
      jsonResponse({ idToken: 'tok', refreshToken: 'ref', expiresIn: '3600' })
    );
    const mgr = new ServerTokenManager({
      apiKey: 'key',
      credentials: () => ({ email: 'a@b.c', password: 'pw' }),
      fetchFn: fetchFn as unknown as typeof fetch,
    });
    const [a, b] = await Promise.all([mgr.getToken(), mgr.getToken()]);
    expect(a).toBe('tok');
    expect(b).toBe('tok');
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });
});

describe('Firestore REST codec + commit writes', () => {
  it('round-trips fields including nested items and timestamps', () => {
    const data = {
      title: 'Dress',
      stockCount: 7,
      price: 129.5,
      active: true,
      items: [{ productId: 'p1', quantity: 2 }],
      expiresAt: '2027-01-01T00:00:00.000Z',
    };
    const encoded = encodeFields(data);
    expect(encoded.stockCount).toEqual({ integerValue: '7' });
    expect(encoded.price).toEqual({ doubleValue: 129.5 });
    expect(decodeFields(encoded)).toEqual(data);
  });

  it('builds set/update/delete writes with REQUEST_TIME transforms', () => {
    const writes = buildCommitWrites('projects/p/databases/db', [
      {
        kind: 'set',
        path: 'orders/ORD-1',
        data: { status: 'confirmed', total: 10, createdAt: SERVER_TIMESTAMP, updatedAt: SERVER_TIMESTAMP },
      },
      { kind: 'update', path: 'products/p1', data: { stockCount: 3, updatedAt: SERVER_TIMESTAMP } },
      { kind: 'set', path: 'promoRedemptions/X_u1', data: { count: 1, updatedAt: SERVER_TIMESTAMP }, merge: true },
      { kind: 'delete', path: 'users/u1/cartItems/p1__M__red' },
    ]);
    const [order, product, redemption, del] = writes;
    expect((order.update as { name: string }).name).toBe(
      'projects/p/databases/db/documents/orders/ORD-1'
    );
    expect(order.updateTransforms).toEqual([
      { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
      { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
    ]);
    // Timestamp sentinel must not leak into fields.
    expect((order.update as { fields: Record<string, unknown> }).fields).not.toHaveProperty('createdAt');
    expect(product.currentDocument).toEqual({ exists: true });
    expect(product.updateMask).toEqual({ fieldPaths: ['stockCount', 'updatedAt'] });
    expect(redemption.updateMask).toEqual({ fieldPaths: ['count', 'updatedAt'] });
    expect(redemption.currentDocument).toBeUndefined();
    expect(del).toEqual({ delete: 'projects/p/databases/db/documents/users/u1/cartItems/p1__M__red' });
  });
});
