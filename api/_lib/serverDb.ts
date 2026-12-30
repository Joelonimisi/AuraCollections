import fs from 'node:fs';
import path from 'node:path';
import { httpError } from './http.js';

/**
 * Server trust model WITHOUT a Firebase service account.
 *
 * Joel cannot generate a service-account key for project dub-physics-c77bw
 * (permission denied), so the server acts as a dedicated Firebase Auth user:
 * it signs in via Identity Toolkit REST with AURA_SERVER_EMAIL +
 * AURA_SERVER_PASSWORD, caches the ID token until near expiry, and performs
 * privileged Firestore writes over the Firestore REST API. firestore.rules
 * grants those writes only to that one verified email (isServer()).
 *
 * The password is a real credential: strong, unique, set only in Vercel env
 * vars, never logged, never committed. Rotate it (change the account
 * password + env) immediately if it ever leaks.
 */

export interface Caller {
  uid: string;
  email: string;
  emailVerified: boolean;
  idToken: string;
}

interface FirebaseConfig {
  projectId: string;
  apiKey: string;
  firestoreDatabaseId?: string;
}

let cachedConfig: FirebaseConfig | null = null;
export function firebaseConfig(): FirebaseConfig {
  if (cachedConfig) return cachedConfig;
  const raw = fs.readFileSync(
    path.resolve(process.cwd(), 'firebase-applet-config.json'),
    'utf8'
  );
  cachedConfig = JSON.parse(raw) as FirebaseConfig;
  return cachedConfig;
}

export function databaseResource(): string {
  const cfg = firebaseConfig();
  return `projects/${cfg.projectId}/databases/${cfg.firestoreDatabaseId || '(default)'}`;
}

function documentsBase(): string {
  return `https://firestore.googleapis.com/v1/${databaseResource()}/documents`;
}

/** Sentinel: written as a REQUEST_TIME transform so rules checks like
 *  `updatedAt == request.time` hold exactly. */
export const SERVER_TIMESTAMP = Symbol('SERVER_TIMESTAMP');
export type ServerTimestamp = typeof SERVER_TIMESTAMP;

// ---------------------------------------------------------------------------
// Firestore REST value codec
// ---------------------------------------------------------------------------

export type RestValue = Record<string, unknown>;

export function encodeValue(value: unknown): RestValue {
  if (value === null || value === undefined) return { nullValue: null };
  if (typeof value === 'boolean') return { booleanValue: value };
  if (typeof value === 'number') {
    return Number.isInteger(value)
      ? { integerValue: String(value) }
      : { doubleValue: value };
  }
  if (typeof value === 'string') return { stringValue: value };
  if (Array.isArray(value)) {
    return { arrayValue: { values: value.map(encodeValue) } };
  }
  if (typeof value === 'object') {
    const fields: Record<string, RestValue> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v === undefined || v === SERVER_TIMESTAMP) continue;
      fields[k] = encodeValue(v);
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(value) };
}

export function decodeValue(value: RestValue | undefined): unknown {
  if (!value) return null;
  if ('nullValue' in value) return null;
  if ('booleanValue' in value) return Boolean(value.booleanValue);
  if ('integerValue' in value) return Number(value.integerValue);
  if ('doubleValue' in value) return Number(value.doubleValue);
  if ('stringValue' in value) return String(value.stringValue);
  if ('timestampValue' in value) return String(value.timestampValue);
  if ('arrayValue' in value) {
    const arr = value.arrayValue as { values?: RestValue[] };
    return (arr.values ?? []).map(decodeValue);
  }
  if ('mapValue' in value) {
    const map = value.mapValue as { fields?: Record<string, RestValue> };
    return decodeFields(map.fields ?? {});
  }
  return null;
}

export function decodeFields(
  fields: Record<string, RestValue>
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(fields)) out[k] = decodeValue(v);
  return out;
}

export function encodeFields(
  data: Record<string, unknown>
): Record<string, RestValue> {
  const fields: Record<string, RestValue> = {};
  for (const [k, v] of Object.entries(data)) {
    if (v === undefined || v === SERVER_TIMESTAMP) continue;
    fields[k] = encodeValue(v);
  }
  return fields;
}

// ---------------------------------------------------------------------------
// Write payload building (exported for unit tests)
// ---------------------------------------------------------------------------

export interface PendingWrite {
  kind: 'set' | 'update' | 'delete';
  path: string;
  data?: Record<string, unknown>;
  merge?: boolean;
}

export function buildCommitWrites(
  database: string,
  writes: PendingWrite[]
): Array<Record<string, unknown>> {
  return writes.map((w) => {
    const name = `${database}/documents/${w.path}`;
    if (w.kind === 'delete') return { delete: name };
    const data = w.data ?? {};
    const timestampPaths = Object.entries(data)
      .filter(([, v]) => v === SERVER_TIMESTAMP)
      .map(([k]) => k);
    const write: Record<string, unknown> = {
      update: { name, fields: encodeFields(data) },
    };
    if (w.kind === 'update' || w.merge) {
      write.updateMask = {
        fieldPaths: [...Object.keys(data)],
      };
    }
    if (w.kind === 'update') {
      write.currentDocument = { exists: true };
    }
    if (timestampPaths.length > 0) {
      write.updateTransforms = timestampPaths.map((fieldPath) => ({
        fieldPath,
        setToServerValue: 'REQUEST_TIME',
      }));
    }
    return write;
  });
}

// ---------------------------------------------------------------------------
// Server-user ID token manager (cache + refresh, injectable for tests)
// ---------------------------------------------------------------------------

type FetchFn = typeof fetch;

export interface ServerCredentials {
  email: string;
  password: string;
}

export function serverCredentialsFromEnv(
  env: Record<string, string | undefined> = process.env
): ServerCredentials | null {
  const email = (env.AURA_SERVER_EMAIL || '').trim();
  const password = env.AURA_SERVER_PASSWORD || '';
  if (!email || !password) return null;
  return { email, password };
}

const EXPIRY_MARGIN_MS = 60_000;

export class ServerTokenManager {
  private cached: { idToken: string; refreshToken: string; expiresAtMs: number } | null =
    null;
  private inflight: Promise<string> | null = null;

  constructor(
    private readonly deps: {
      apiKey: string;
      credentials: () => ServerCredentials | null;
      fetchFn?: FetchFn;
      now?: () => number;
    }
  ) {}

  private now(): number {
    return this.deps.now ? this.deps.now() : Date.now();
  }

  private fetchFn(): FetchFn {
    return this.deps.fetchFn ?? fetch;
  }

  /** Test hook: is a still-valid token cached? */
  hasValidCachedToken(): boolean {
    return Boolean(
      this.cached && this.cached.expiresAtMs - EXPIRY_MARGIN_MS > this.now()
    );
  }

  async getToken(): Promise<string> {
    if (this.hasValidCachedToken()) return this.cached!.idToken;
    if (this.inflight) return this.inflight;
    this.inflight = this.acquire().finally(() => {
      this.inflight = null;
    });
    return this.inflight;
  }

  private async acquire(): Promise<string> {
    const creds = this.deps.credentials();
    if (!creds) {
      throw httpError(
        503,
        'Server order processing is not configured yet (AURA_SERVER_EMAIL / AURA_SERVER_PASSWORD are not set).'
      );
    }
    // Prefer refresh when we have a refresh token; fall back to sign-in.
    if (this.cached?.refreshToken) {
      try {
        return await this.refresh(this.cached.refreshToken);
      } catch {
        this.cached = null;
      }
    }
    return this.signIn(creds);
  }

  private async signIn(creds: ServerCredentials): Promise<string> {
    const res = await this.fetchFn()(
      `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(this.deps.apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: creds.email,
          password: creds.password,
          returnSecureToken: true,
        }),
      }
    );
    const data = (await res.json().catch(() => ({}))) as {
      idToken?: string;
      refreshToken?: string;
      expiresIn?: string;
    };
    if (!res.ok || !data.idToken || !data.refreshToken) {
      // Deliberately no provider detail: never echo credential-adjacent errors.
      throw httpError(
        503,
        'Server account sign-in failed. Check AURA_SERVER_EMAIL / AURA_SERVER_PASSWORD in Vercel env vars.'
      );
    }
    this.cached = {
      idToken: data.idToken,
      refreshToken: data.refreshToken,
      expiresAtMs: this.now() + Number(data.expiresIn || 3600) * 1000,
    };
    return data.idToken;
  }

  private async refresh(refreshToken: string): Promise<string> {
    const res = await this.fetchFn()(
      `https://securetoken.googleapis.com/v1/token?key=${encodeURIComponent(this.deps.apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'refresh_token',
          refresh_token: refreshToken,
        }).toString(),
      }
    );
    const data = (await res.json().catch(() => ({}))) as {
      id_token?: string;
      refresh_token?: string;
      expires_in?: string;
    };
    if (!res.ok || !data.id_token) throw new Error('refresh failed');
    this.cached = {
      idToken: data.id_token,
      refreshToken: data.refresh_token || refreshToken,
      expiresAtMs: this.now() + Number(data.expires_in || 3600) * 1000,
    };
    return data.id_token;
  }
}

let sharedManager: ServerTokenManager | null = null;
export function serverTokenManager(): ServerTokenManager {
  if (!sharedManager) {
    sharedManager = new ServerTokenManager({
      apiKey: firebaseConfig().apiKey,
      credentials: () => serverCredentialsFromEnv(),
    });
  }
  return sharedManager;
}

// ---------------------------------------------------------------------------
// Firestore REST client acting as the server user
// ---------------------------------------------------------------------------

export interface Tx {
  get(path: string): Promise<Record<string, unknown> | null>;
  list(collectionPath: string): Promise<Array<{ id: string; path: string; data: Record<string, unknown> }>>;
  set(path: string, data: Record<string, unknown>, opts?: { merge?: boolean }): void;
  update(path: string, data: Record<string, unknown>): void;
  delete(path: string): void;
}

function encodePath(path: string): string {
  return path.split('/').map(encodeURIComponent).join('/');
}

export class ServerDb {
  constructor(private readonly tokens: ServerTokenManager = serverTokenManager()) {}

  private async request(
    url: string,
    init: { method?: string; body?: unknown } = {}
  ): Promise<{ status: number; json: Record<string, unknown> }> {
    const token = await this.tokens.getToken();
    const res = await fetch(url, {
      method: init.method ?? 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    return { status: res.status, json };
  }

  async getDoc(
    path: string,
    transaction?: string
  ): Promise<Record<string, unknown> | null> {
    const qs = transaction ? `?transaction=${encodeURIComponent(transaction)}` : '';
    const { status, json } = await this.request(
      `${documentsBase()}/${encodePath(path)}${qs}`
    );
    if (status === 404) return null;
    if (status !== 200) {
      throw httpError(502, `Firestore read failed for ${path} (${status}).`);
    }
    return decodeFields((json.fields as Record<string, RestValue>) ?? {});
  }

  async listDocs(
    collectionPath: string,
    transaction?: string
  ): Promise<Array<{ id: string; path: string; data: Record<string, unknown> }>> {
    const params = new URLSearchParams({ pageSize: '100' });
    if (transaction) params.set('transaction', transaction);
    const { status, json } = await this.request(
      `${documentsBase()}/${encodePath(collectionPath)}?${params.toString()}`
    );
    if (status !== 200) {
      throw httpError(502, `Firestore list failed for ${collectionPath} (${status}).`);
    }
    const docs = (json.documents as Array<Record<string, unknown>>) ?? [];
    return docs.map((d) => {
      const name = String(d.name || '');
      const rel = name.split('/documents/')[1] ?? name;
      return {
        id: rel.split('/').pop() ?? rel,
        path: rel,
        data: decodeFields((d.fields as Record<string, RestValue>) ?? {}),
      };
    });
  }

  /** Non-transactional partial update (e.g. refund status after the fact). */
  async updateDoc(path: string, data: Record<string, unknown>): Promise<void> {
    const writes = buildCommitWrites(databaseResource(), [
      { kind: 'update', path, data },
    ]);
    const { status } = await this.request(`${documentsBase()}:commit`, {
      method: 'POST',
      body: { writes },
    });
    if (status !== 200) {
      throw httpError(502, `Firestore update failed for ${path} (${status}).`);
    }
  }

  /**
   * Read-write transaction over REST: beginTransaction → reads bound to the
   * transaction → commit buffered writes. Retries the whole function on
   * ABORTED (concurrent modification), like the Admin SDK did.
   */
  async runTransaction<T>(fn: (tx: Tx) => Promise<T>, attempts = 3): Promise<T> {
    let lastError: unknown = null;
    for (let attempt = 1; attempt <= attempts; attempt++) {
      const begin = await this.request(`${documentsBase()}:beginTransaction`, {
        method: 'POST',
        body: { options: { readWrite: {} } },
      });
      if (begin.status !== 200 || typeof begin.json.transaction !== 'string') {
        throw httpError(502, `Firestore transaction could not start (${begin.status}).`);
      }
      const transaction = begin.json.transaction as string;
      const writes: PendingWrite[] = [];
      const tx: Tx = {
        get: (p) => this.getDoc(p, transaction),
        list: (p) => this.listDocs(p, transaction),
        set: (p, data, opts) =>
          writes.push({ kind: 'set', path: p, data, merge: opts?.merge }),
        update: (p, data) => writes.push({ kind: 'update', path: p, data }),
        delete: (p) => writes.push({ kind: 'delete', path: p }),
      };
      try {
        const result = await fn(tx);
        const commit = await this.request(`${documentsBase()}:commit`, {
          method: 'POST',
          body: {
            transaction,
            writes: buildCommitWrites(databaseResource(), writes),
          },
        });
        if (commit.status === 200) return result;
        const errObj = commit.json.error as { status?: string; message?: string } | undefined;
        if (errObj?.status === 'ABORTED' && attempt < attempts) {
          lastError = new Error('transaction aborted; retrying');
          continue;
        }
        if (errObj?.status === 'PERMISSION_DENIED') {
          throw httpError(
            503,
            'Firestore rules denied the server write. Confirm the server account is claimed/verified and the latest firestore.rules is deployed.'
          );
        }
        throw httpError(
          502,
          `Firestore commit failed (${commit.status}${errObj?.status ? ` ${errObj.status}` : ''}).`
        );
      } catch (err) {
        // Best-effort rollback; ignore failures (transaction expires anyway).
        await this.request(`${documentsBase()}:rollback`, {
          method: 'POST',
          body: { transaction },
        }).catch(() => undefined);
        throw err;
      }
    }
    throw lastError instanceof Error ? lastError : httpError(502, 'Firestore transaction failed.');
  }
}

let sharedDb: ServerDb | null = null;
export function serverDb(): ServerDb {
  if (!sharedDb) sharedDb = new ServerDb();
  return sharedDb;
}

/** Getter shape used by quoteOrder; reads as the server user. */
export function serverGetter(db: ServerDb = serverDb()) {
  return (path: string) => db.getDoc(path);
}

// ---------------------------------------------------------------------------
// Caller verification (Identity Toolkit lookup — no Admin SDK needed)
// ---------------------------------------------------------------------------

export async function verifyCaller(
  authHeader: string | undefined,
  opts: { requireVerified?: boolean } = {}
): Promise<Caller> {
  if (!authHeader?.startsWith('Bearer ')) {
    throw httpError(401, 'Sign in required.');
  }
  const idToken = authHeader.slice('Bearer '.length).trim();
  if (!idToken || idToken.length > 4096) {
    throw httpError(401, 'Invalid authentication token.');
  }
  const res = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseConfig().apiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken }),
    }
  );
  const data = (await res.json().catch(() => ({}))) as {
    users?: Array<{ localId?: string; email?: string; emailVerified?: boolean }>;
  };
  const user = res.ok ? data.users?.[0] : undefined;
  if (!user?.localId || !user?.email) {
    throw httpError(401, 'Unable to verify user session. Please sign in again.');
  }
  const caller: Caller = {
    uid: user.localId,
    email: user.email,
    emailVerified: Boolean(user.emailVerified),
    idToken,
  };
  if (opts.requireVerified && !caller.emailVerified) {
    throw httpError(403, 'Please verify your email address before checking out.');
  }
  return caller;
}

export function isAdminEmail(email: string): boolean {
  return email.toLowerCase() === 'joelonoruoiza@gmail.com';
}

export async function callerIsAdmin(caller: Caller): Promise<boolean> {
  if (!caller.emailVerified) return false;
  if (isAdminEmail(caller.email)) return true;
  // Rules allow a user to get their own admins/{uid} doc — read it with the
  // caller's own token, no server credential needed.
  const res = await fetch(
    `${documentsBase()}/admins/${encodeURIComponent(caller.uid)}`,
    { headers: { Authorization: `Bearer ${caller.idToken}` } }
  );
  return res.status === 200;
}
