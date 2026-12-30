import fs from 'node:fs';
import path from 'node:path';
import { getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  getAuth,
  inMemoryPersistence,
  initializeAuth,
  setPersistence,
  signInWithEmailAndPassword,
  type Auth,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDocs,
  getDoc as sdkGetDoc,
  initializeFirestore,
  limit,
  query,
  runTransaction as sdkRunTransaction,
  serverTimestamp,
  updateDoc as sdkUpdateDoc,
  type DocumentReference,
  type Firestore,
  type Transaction,
} from 'firebase/firestore';
import { httpError } from './http.js';

/**
 * Server trust model WITHOUT a Firebase service account.
 *
 * Joel cannot generate a service-account key for project dub-physics-c77bw
 * (permission denied), so the server acts as a dedicated Firebase Auth user:
 * it signs in with AURA_SERVER_EMAIL + AURA_SERVER_PASSWORD and performs
 * privileged Firestore writes through the Firebase client SDK.
 * firestore.rules grants those writes only to that one verified email
 * (isServer()).
 *
 * Why the client SDK and not Firestore REST: the REST transaction endpoints
 * (beginTransaction / commit / rollback) are IAM/OAuth methods and are NOT
 * evaluated against security rules, so a Firebase Auth ID token is rejected
 * with 403 ("Firestore transaction could not start (403)" in production).
 * The client SDK speaks the rules-evaluated protocol, so the server user
 * gets exactly the access isServer() grants — no more.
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
  authDomain?: string;
  appId?: string;
  storageBucket?: string;
  messagingSenderId?: string;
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

function documentsBase(): string {
  const cfg = firebaseConfig();
  const dbId = cfg.firestoreDatabaseId || '(default)';
  return `https://firestore.googleapis.com/v1/projects/${cfg.projectId}/databases/${dbId}/documents`;
}

/** Sentinel: materialized as serverTimestamp() so rules checks like
 *  `updatedAt == request.time` hold exactly. */
export const SERVER_TIMESTAMP = Symbol('SERVER_TIMESTAMP');
export type ServerTimestamp = typeof SERVER_TIMESTAMP;

// ---------------------------------------------------------------------------
// Data materialization / normalization
// ---------------------------------------------------------------------------

/**
 * Convert caller write data to SDK write data: SERVER_TIMESTAMP sentinel →
 * serverTimestamp(), undefined fields dropped (the SDK rejects undefined),
 * nested maps/arrays recursed. `timestampFactory` is injectable for tests.
 */
export function materializeData(
  data: Record<string, unknown>,
  timestampFactory: () => unknown = () => serverTimestamp()
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(data)) {
    if (v === undefined) continue;
    out[k] = materializeValue(v, timestampFactory);
  }
  return out;
}

function materializeValue(v: unknown, timestampFactory: () => unknown): unknown {
  if (v === SERVER_TIMESTAMP) return timestampFactory();
  if (Array.isArray(v)) return v.map((item) => materializeValue(item, timestampFactory));
  if (v !== null && typeof v === 'object' && !(v instanceof Date)) {
    return materializeData(v as Record<string, unknown>, timestampFactory);
  }
  return v;
}

/**
 * Normalize SDK snapshot data to the plain shape callers already expect
 * (the old REST codec returned timestamps as ISO strings).
 */
export function normalizeData(
  data: Record<string, unknown>
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(data)) out[k] = normalizeValue(v);
  return out;
}

function normalizeValue(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(normalizeValue);
  if (v !== null && typeof v === 'object') {
    const maybeTs = v as { toDate?: unknown; seconds?: unknown; nanoseconds?: unknown };
    if (
      typeof maybeTs.toDate === 'function' &&
      typeof maybeTs.seconds === 'number' &&
      typeof maybeTs.nanoseconds === 'number'
    ) {
      return (maybeTs.toDate as () => Date).call(v).toISOString();
    }
    if (v instanceof Date) return v.toISOString();
    // Only recurse into plain objects; leave SDK value types untouched.
    if (Object.getPrototypeOf(v) === Object.prototype) {
      return normalizeData(v as Record<string, unknown>);
    }
  }
  return v;
}

// ---------------------------------------------------------------------------
// Server-user session (sign-in caching, injectable for tests)
// ---------------------------------------------------------------------------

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

export interface CurrentSession<T> {
  email: string;
  value: T;
}

/**
 * Ensures a signed-in server session, reusing the SDK's auth state across
 * warm invocations. Revalidates (token refresh) after a TTL, re-signs-in on
 * email mismatch or refresh failure, dedupes concurrent callers, and 503s
 * cleanly when env is unset — without ever logging the password.
 */
export class ServerAuthSession<T> {
  private inflight: Promise<T> | null = null;
  private lastValidatedMs = 0;

  constructor(
    private readonly deps: {
      credentials: () => ServerCredentials | null;
      currentSession: () => CurrentSession<T> | null;
      signIn: (creds: ServerCredentials) => Promise<T>;
      refresh?: (value: T) => Promise<void>;
      now?: () => number;
      ttlMs?: number;
    }
  ) {}

  private now(): number {
    return this.deps.now ? this.deps.now() : Date.now();
  }

  async ensure(): Promise<T> {
    const creds = this.deps.credentials();
    if (!creds) {
      throw httpError(
        503,
        'Server order processing is not configured yet (AURA_SERVER_EMAIL / AURA_SERVER_PASSWORD are not set).'
      );
    }
    const current = this.deps.currentSession();
    const ttl = this.deps.ttlMs ?? 50 * 60_000;
    if (
      current &&
      current.email.toLowerCase() === creds.email.toLowerCase() &&
      this.now() - this.lastValidatedMs < ttl
    ) {
      return current.value;
    }
    if (this.inflight) return this.inflight;
    this.inflight = this.acquire(creds, current)
      .then((value) => {
        this.lastValidatedMs = this.now();
        return value;
      })
      .finally(() => {
        this.inflight = null;
      });
    return this.inflight;
  }

  private async acquire(
    creds: ServerCredentials,
    current: CurrentSession<T> | null
  ): Promise<T> {
    if (
      current &&
      current.email.toLowerCase() === creds.email.toLowerCase() &&
      this.deps.refresh
    ) {
      try {
        await this.deps.refresh(current.value);
        return current.value;
      } catch {
        // Fall through to a fresh sign-in.
      }
    }
    try {
      return await this.deps.signIn(creds);
    } catch {
      // Deliberately no provider detail: never echo credential-adjacent errors.
      throw httpError(
        503,
        'Server account sign-in failed. Check AURA_SERVER_EMAIL / AURA_SERVER_PASSWORD in Vercel env vars.'
      );
    }
  }
}

// ---------------------------------------------------------------------------
// Firebase app / auth / firestore singletons (per warm instance)
// ---------------------------------------------------------------------------

const SERVER_APP_NAME = 'aura-server';
let serverApp: FirebaseApp | null = null;
let serverAuth: Auth | null = null;
let serverFirestore: Firestore | null = null;

function getServerApp(): FirebaseApp {
  if (serverApp) return serverApp;
  const existing = getApps().find((a) => a.name === SERVER_APP_NAME);
  if (existing) {
    serverApp = existing;
    return existing;
  }
  const cfg = firebaseConfig();
  serverApp = initializeApp(
    {
      apiKey: cfg.apiKey,
      authDomain: cfg.authDomain,
      projectId: cfg.projectId,
      appId: cfg.appId,
      storageBucket: cfg.storageBucket,
      messagingSenderId: cfg.messagingSenderId,
    },
    SERVER_APP_NAME
  );
  return serverApp;
}

function getServerAuth(): Auth {
  if (serverAuth) return serverAuth;
  const app = getServerApp();
  try {
    serverAuth = initializeAuth(app, { persistence: inMemoryPersistence });
  } catch {
    // Already initialized (e.g. module reloaded on a warm instance).
    serverAuth = getAuth(app);
  }
  return serverAuth;
}

function getServerFirestore(): Firestore {
  if (serverFirestore) return serverFirestore;
  const app = getServerApp();
  const dbId = firebaseConfig().firestoreDatabaseId;
  // Long polling is the reliable transport in serverless Node, where the
  // default WebChannel streaming can stall or be cut off between invocations.
  serverFirestore = dbId
    ? initializeFirestore(app, { experimentalForceLongPolling: true }, dbId)
    : initializeFirestore(app, { experimentalForceLongPolling: true });
  return serverFirestore;
}

let sharedSession: ServerAuthSession<Firestore> | null = null;
function serverSession(): ServerAuthSession<Firestore> {
  if (!sharedSession) {
    sharedSession = new ServerAuthSession<Firestore>({
      credentials: () => serverCredentialsFromEnv(),
      currentSession: () => {
        const user = getServerAuth().currentUser;
        if (!user?.email) return null;
        return { email: user.email, value: getServerFirestore() };
      },
      signIn: async (creds) => {
        const auth = getServerAuth();
        await setPersistence(auth, inMemoryPersistence).catch(() => undefined);
        await signInWithEmailAndPassword(auth, creds.email, creds.password);
        return getServerFirestore();
      },
      refresh: async () => {
        const user = getServerAuth().currentUser;
        if (!user) throw new Error('no current user');
        // Returns the cached token, refreshing it first if it has expired.
        await user.getIdToken();
      },
    });
  }
  return sharedSession;
}

// ---------------------------------------------------------------------------
// Backend abstraction (real SDK implementation + test fakes)
// ---------------------------------------------------------------------------

export interface ListedDoc {
  id: string;
  path: string;
  data: Record<string, unknown>;
}

export interface RawTx {
  get(path: string): Promise<Record<string, unknown> | null>;
  set(path: string, data: Record<string, unknown>, opts?: { merge?: boolean }): void;
  update(path: string, data: Record<string, unknown>): void;
  delete(path: string): void;
}

export interface FirestoreBackend {
  getDoc(path: string): Promise<Record<string, unknown> | null>;
  listDocs(collectionPath: string): Promise<ListedDoc[]>;
  updateDoc(path: string, data: Record<string, unknown>): Promise<void>;
  transact<T>(fn: (raw: RawTx) => Promise<T>): Promise<T>;
}

function backendFromFirestore(db: Firestore): FirestoreBackend {
  const ref = (path: string): DocumentReference => doc(db, path);
  return {
    async getDoc(path) {
      const snap = await sdkGetDoc(ref(path));
      return snap.exists() ? normalizeData(snap.data()) : null;
    },
    async listDocs(collectionPath) {
      const snap = await getDocs(query(collection(db, collectionPath), limit(100)));
      return snap.docs.map((d) => ({
        id: d.id,
        path: d.ref.path,
        data: normalizeData(d.data()),
      }));
    },
    async updateDoc(path, data) {
      await sdkUpdateDoc(ref(path), materializeData(data));
    },
    async transact(fn) {
      return sdkRunTransaction(
        db,
        async (transaction: Transaction) => {
          const raw: RawTx = {
            async get(path) {
              const snap = await transaction.get(ref(path));
              return snap.exists() ? normalizeData(snap.data()) : null;
            },
            set(path, data, opts) {
              transaction.set(ref(path), materializeData(data), {
                merge: Boolean(opts?.merge),
              });
            },
            update(path, data) {
              transaction.update(ref(path), materializeData(data));
            },
            delete(path) {
              transaction.delete(ref(path));
            },
          };
          return fn(raw);
        },
        { maxAttempts: 3 }
      );
    },
  };
}

function mapFirestoreError(err: unknown, context: string): Error {
  const statusCode = (err as { statusCode?: unknown })?.statusCode;
  if (typeof statusCode === 'number') return err as Error; // our httpError
  const code = String((err as { code?: unknown })?.code || '');
  if (code === 'permission-denied') {
    return httpError(
      503,
      'Firestore rules denied the server write. Confirm the server account is claimed/verified and the latest firestore.rules is deployed.'
    );
  }
  return httpError(502, `Firestore ${context} failed${code ? ` (${code})` : ''}.`);
}

// ---------------------------------------------------------------------------
// ServerDb — interface preserved for orders.ts / cancel.ts / webhook.ts
// ---------------------------------------------------------------------------

export interface Tx {
  get(path: string): Promise<Record<string, unknown> | null>;
  list(collectionPath: string): Promise<ListedDoc[]>;
  set(path: string, data: Record<string, unknown>, opts?: { merge?: boolean }): void;
  update(path: string, data: Record<string, unknown>): void;
  delete(path: string): void;
}

export interface PendingWrite {
  kind: 'set' | 'update' | 'delete';
  path: string;
  data?: Record<string, unknown>;
  merge?: boolean;
}

export class ServerDb {
  constructor(
    private readonly ensureBackend: () => Promise<FirestoreBackend> = async () =>
      backendFromFirestore(await serverSession().ensure())
  ) {}

  async getDoc(path: string): Promise<Record<string, unknown> | null> {
    const backend = await this.ensureBackend();
    try {
      return await backend.getDoc(path);
    } catch (err) {
      throw mapFirestoreError(err, `read for ${path}`);
    }
  }

  async listDocs(collectionPath: string): Promise<ListedDoc[]> {
    const backend = await this.ensureBackend();
    try {
      return await backend.listDocs(collectionPath);
    } catch (err) {
      throw mapFirestoreError(err, `list for ${collectionPath}`);
    }
  }

  /** Non-transactional partial update (e.g. refund status after the fact). */
  async updateDoc(path: string, data: Record<string, unknown>): Promise<void> {
    const backend = await this.ensureBackend();
    try {
      await backend.updateDoc(path, data);
    } catch (err) {
      throw mapFirestoreError(err, `update for ${path}`);
    }
  }

  /**
   * Transaction with buffered writes: fn reads through the SDK transaction
   * and queues writes; queued writes are applied, in order, only after fn
   * resolves — so every read happens before any write, as SDK transactions
   * require. tx.list discovers doc paths with a non-transactional list
   * (SDK transactions cannot query), then re-reads each doc inside the
   * transaction so those docs join the transaction's read set.
   */
  async runTransaction<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
    const backend = await this.ensureBackend();
    try {
      return await backend.transact(async (raw) => {
        const writes: PendingWrite[] = [];
        const tx: Tx = {
          get: (p) => raw.get(p),
          list: async (collectionPath) => {
            const discovered = await backend.listDocs(collectionPath);
            const docs: ListedDoc[] = [];
            for (const d of discovered) {
              const data = await raw.get(d.path);
              if (data) docs.push({ id: d.id, path: d.path, data });
            }
            return docs;
          },
          set: (p, data, opts) =>
            writes.push({ kind: 'set', path: p, data, merge: opts?.merge }),
          update: (p, data) => writes.push({ kind: 'update', path: p, data }),
          delete: (p) => writes.push({ kind: 'delete', path: p }),
        };
        const result = await fn(tx);
        for (const w of writes) {
          if (w.kind === 'set') raw.set(w.path, w.data ?? {}, { merge: w.merge });
          else if (w.kind === 'update') raw.update(w.path, w.data ?? {});
          else raw.delete(w.path);
        }
        return result;
      });
    } catch (err) {
      throw mapFirestoreError(err, 'transaction');
    }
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
  // caller's own token (plain document GET is rules-evaluated over REST).
  const res = await fetch(
    `${documentsBase()}/admins/${encodeURIComponent(caller.uid)}`,
    { headers: { Authorization: `Bearer ${caller.idToken}` } }
  );
  return res.status === 200;
}
