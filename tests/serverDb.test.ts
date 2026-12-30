import { describe, expect, it, vi } from 'vitest';
import {
  materializeData,
  normalizeData,
  SERVER_TIMESTAMP,
  ServerAuthSession,
  ServerDb,
  serverCredentialsFromEnv,
  type FirestoreBackend,
  type ListedDoc,
  type PendingWrite,
  type RawTx,
} from '../api/_lib/serverDb';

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

describe('ServerAuthSession', () => {
  const creds = { email: 'joelonoruoiza+auraserver@gmail.com', password: 'pw' };

  it('503s cleanly when env is unset, without signing in', async () => {
    const signIn = vi.fn(async () => 'db');
    const session = new ServerAuthSession<string>({
      credentials: () => null,
      currentSession: () => null,
      signIn,
    });
    await expect(session.ensure()).rejects.toMatchObject({ statusCode: 503 });
    expect(signIn).not.toHaveBeenCalled();
  });

  it('signs in once, then reuses the current session within the TTL', async () => {
    let current: { email: string; value: string } | null = null;
    const signIn = vi.fn(async () => {
      current = { email: creds.email, value: 'db' };
      return 'db';
    });
    const session = new ServerAuthSession<string>({
      credentials: () => creds,
      currentSession: () => current,
      signIn,
    });
    expect(await session.ensure()).toBe('db');
    expect(await session.ensure()).toBe('db');
    expect(signIn).toHaveBeenCalledTimes(1);
  });

  it('dedupes concurrent ensure() calls', async () => {
    const signIn = vi.fn(async () => 'db');
    const session = new ServerAuthSession<string>({
      credentials: () => creds,
      currentSession: () => null,
      signIn,
    });
    const [a, b] = await Promise.all([session.ensure(), session.ensure()]);
    expect(a).toBe('db');
    expect(b).toBe('db');
    expect(signIn).toHaveBeenCalledTimes(1);
  });

  it('refreshes after the TTL and falls back to sign-in if refresh fails', async () => {
    let now = 0;
    const refresh = vi.fn(async () => {
      throw new Error('refresh failed');
    });
    const signIn = vi.fn(async () => 'db2');
    const session = new ServerAuthSession<string>({
      credentials: () => creds,
      currentSession: () => ({ email: creds.email, value: 'db1' }),
      signIn,
      refresh,
      now: () => now,
      ttlMs: 60_000,
    });
    // lastValidatedMs starts at 0; move past the TTL so it revalidates.
    now = 61_000;
    expect(await session.ensure()).toBe('db2');
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(signIn).toHaveBeenCalledTimes(1);
  });

  it('re-signs-in when the current user is a different email', async () => {
    const signIn = vi.fn(async () => 'db');
    const session = new ServerAuthSession<string>({
      credentials: () => creds,
      currentSession: () => ({ email: 'someone-else@gmail.com', value: 'db' }),
      signIn,
    });
    expect(await session.ensure()).toBe('db');
    expect(signIn).toHaveBeenCalledTimes(1);
  });

  it('maps sign-in failure to a clean 503 with no provider detail', async () => {
    const session = new ServerAuthSession<string>({
      credentials: () => creds,
      currentSession: () => null,
      signIn: async () => {
        throw new Error('auth/wrong-password: secret-adjacent detail');
      },
    });
    const err = await session.ensure().catch((e: Error) => e);
    expect(err).toMatchObject({ statusCode: 503 });
    expect((err as Error).message).not.toContain('wrong-password');
  });
});

describe('materializeData / normalizeData', () => {
  it('replaces the timestamp sentinel and drops undefined, recursively', () => {
    const out = materializeData(
      {
        status: 'confirmed',
        promoCode: undefined,
        createdAt: SERVER_TIMESTAMP,
        items: [{ productId: 'p1', note: undefined, at: SERVER_TIMESTAMP }],
        meta: { updatedAt: SERVER_TIMESTAMP, keep: 1 },
      },
      () => 'SERVER_TIME'
    );
    expect(out).toEqual({
      status: 'confirmed',
      createdAt: 'SERVER_TIME',
      items: [{ productId: 'p1', at: 'SERVER_TIME' }],
      meta: { updatedAt: 'SERVER_TIME', keep: 1 },
    });
    expect(out).not.toHaveProperty('promoCode');
  });

  it('normalizes SDK timestamps to ISO strings', () => {
    const ts = {
      seconds: 1_700_000_000,
      nanoseconds: 0,
      toDate: () => new Date(1_700_000_000_000),
    };
    expect(normalizeData({ createdAt: ts, nested: { at: ts }, n: 3 })).toEqual({
      createdAt: '2023-11-14T22:13:20.000Z',
      nested: { at: '2023-11-14T22:13:20.000Z' },
      n: 3,
    });
  });
});

/** In-memory backend recording transaction reads/writes in order. */
function fakeBackend(seed: Record<string, Record<string, unknown>> = {}) {
  const store = new Map(Object.entries(seed));
  const events: string[] = [];
  const applied: PendingWrite[] = [];
  const backend: FirestoreBackend = {
    async getDoc(path) {
      events.push(`get:${path}`);
      return store.get(path) ?? null;
    },
    async listDocs(collectionPath): Promise<ListedDoc[]> {
      events.push(`list:${collectionPath}`);
      return [...store.entries()]
        .filter(([p]) => p.startsWith(`${collectionPath}/`))
        .map(([p, data]) => ({ id: p.split('/').pop()!, path: p, data }));
    },
    async updateDoc(path, data) {
      events.push(`update:${path}`);
      store.set(path, { ...(store.get(path) ?? {}), ...data });
    },
    async transact(fn) {
      const raw: RawTx = {
        async get(path) {
          events.push(`tx.get:${path}`);
          return store.get(path) ?? null;
        },
        set(path, data, opts) {
          events.push(`tx.set:${path}`);
          applied.push({ kind: 'set', path, data, merge: opts?.merge });
        },
        update(path, data) {
          events.push(`tx.update:${path}`);
          applied.push({ kind: 'update', path, data });
        },
        delete(path) {
          events.push(`tx.delete:${path}`);
          applied.push({ kind: 'delete', path });
        },
      };
      return fn(raw);
    },
  };
  return { backend, events, applied, store };
}

describe('ServerDb.runTransaction', () => {
  it('buffers writes until fn resolves, applying them in order after all reads', async () => {
    const { backend, events, applied } = fakeBackend({
      'products/p1': { stockCount: 5 },
      'users/u1/cartItems/p1__M__red': { productId: 'p1', quantity: 1 },
      'users/u1/cartItems/p2__L__blue': { productId: 'p2', quantity: 2 },
    });
    const db = new ServerDb(async () => backend);
    const result = await db.runTransaction(async (tx) => {
      const product = await tx.get('products/p1');
      const cart = await tx.list('users/u1/cartItems');
      tx.set('orders/ORD-1', { status: 'confirmed', createdAt: SERVER_TIMESTAMP });
      tx.update('products/p1', {
        stockCount: Number(product!.stockCount) - 1,
        updatedAt: SERVER_TIMESTAMP,
      });
      cart.forEach((d) => tx.delete(d.path));
      // Nothing applied yet — writes are buffered.
      expect(applied).toHaveLength(0);
      return cart.length;
    });
    expect(result).toBe(2);
    expect(applied.map((w) => `${w.kind}:${w.path}`)).toEqual([
      'set:orders/ORD-1',
      'update:products/p1',
      'delete:users/u1/cartItems/p1__M__red',
      'delete:users/u1/cartItems/p2__L__blue',
    ]);
    // Every read precedes every applied write (SDK transaction rule), and
    // tx.list re-read each discovered doc inside the transaction.
    const firstWrite = events.findIndex((e) => e.startsWith('tx.set:'));
    const reads = events.slice(0, firstWrite);
    expect(reads).toContain('tx.get:users/u1/cartItems/p1__M__red');
    expect(reads).toContain('tx.get:users/u1/cartItems/p2__L__blue');
    expect(events.slice(firstWrite).some((e) => e.includes('.get:'))).toBe(false);
  });

  it('applies no writes when fn throws', async () => {
    const { backend, applied } = fakeBackend({ 'orders/ORD-1': { status: 'confirmed' } });
    const db = new ServerDb(async () => backend);
    await expect(
      db.runTransaction(async (tx) => {
        await tx.get('orders/ORD-1');
        tx.update('orders/ORD-1', { status: 'cancelled' });
        throw Object.assign(new Error('nope'), { statusCode: 409 });
      })
    ).rejects.toMatchObject({ statusCode: 409 });
    expect(applied).toHaveLength(0);
  });

  it('maps permission-denied to an actionable 503', async () => {
    const backend: FirestoreBackend = {
      getDoc: async () => null,
      listDocs: async () => [],
      updateDoc: async () => undefined,
      transact: async () => {
        throw Object.assign(new Error('denied'), { code: 'permission-denied' });
      },
    };
    const db = new ServerDb(async () => backend);
    await expect(db.runTransaction(async () => 1)).rejects.toMatchObject({
      statusCode: 503,
    });
  });
});
