import fs from 'node:fs';
import path from 'node:path';
import { cert, getApps, initializeApp, type App } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { httpError } from './http.js';

export interface Caller {
  uid: string;
  email: string;
  emailVerified: boolean;
}

function firestoreDatabaseId(): string {
  try {
    const raw = fs.readFileSync(
      path.resolve(process.cwd(), 'firebase-applet-config.json'),
      'utf8'
    );
    const cfg = JSON.parse(raw) as { firestoreDatabaseId?: string };
    return cfg.firestoreDatabaseId || '(default)';
  } catch {
    return '(default)';
  }
}

let cachedApp: App | null = null;

export function adminApp(): App {
  if (cachedApp) return cachedApp;
  const existing = getApps()[0];
  if (existing) {
    cachedApp = existing;
    return existing;
  }
  const raw = (process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '').trim();
  if (!raw) {
    throw httpError(
      503,
      'Server order processing is not configured yet (FIREBASE_SERVICE_ACCOUNT_JSON is not set).'
    );
  }
  let parsed: { project_id?: string; client_email?: string; private_key?: string };
  try {
    parsed = JSON.parse(raw) as typeof parsed;
  } catch {
    throw httpError(503, 'FIREBASE_SERVICE_ACCOUNT_JSON is not valid JSON.');
  }
  if (!parsed.project_id || !parsed.client_email || !parsed.private_key) {
    throw httpError(503, 'FIREBASE_SERVICE_ACCOUNT_JSON is missing required fields.');
  }
  cachedApp = initializeApp({
    credential: cert({
      projectId: parsed.project_id,
      clientEmail: parsed.client_email,
      privateKey: parsed.private_key.replace(/\\n/g, '\n'),
    }),
    projectId: parsed.project_id,
  });
  return cachedApp;
}

export function adminDb(): Firestore {
  return getFirestore(adminApp(), firestoreDatabaseId());
}

export async function verifyCaller(
  authHeader: string | undefined,
  opts: { requireVerified?: boolean } = {}
): Promise<Caller> {
  if (!authHeader?.startsWith('Bearer ')) {
    throw httpError(401, 'Sign in required.');
  }
  const idToken = authHeader.slice('Bearer '.length).trim();
  if (!idToken || idToken.length > 4096) throw httpError(401, 'Invalid authentication token.');
  let decoded;
  try {
    decoded = await getAuth(adminApp()).verifyIdToken(idToken);
  } catch (err) {
    if ((err as { statusCode?: number })?.statusCode) throw err;
    throw httpError(401, 'Unable to verify user session. Please sign in again.');
  }
  if (!decoded.email) throw httpError(401, 'Authenticated account is missing an email address.');
  const caller: Caller = {
    uid: decoded.uid,
    email: decoded.email,
    emailVerified: Boolean(decoded.email_verified),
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
  const snap = await adminDb().collection('admins').doc(caller.uid).get();
  return snap.exists;
}
