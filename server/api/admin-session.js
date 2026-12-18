import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { dbRpc } from './database.js';
import { HttpError } from './http.js';

const COOKIE_NAME = 'deltadev_admin';
const SESSION_TTL_SECONDS = 8 * 60 * 60;

function sessionSecret() {
  const secret = process.env.ADMIN_SESSION_SECRET;
  if (!secret || secret.length < 32) {
    const error = new Error('Admin session configuration is missing.');
    error.code = 'CONFIG_MISSING';
    throw error;
  }
  return secret;
}

function constantTimeEqual(left, right) {
  const leftDigest = createHash('sha256').update(String(left)).digest();
  const rightDigest = createHash('sha256').update(String(right)).digest();
  return timingSafeEqual(leftDigest, rightDigest);
}

function parseSessionCookie(request) {
  const cookie = request.headers.get('cookie') || '';
  const value = cookie.split(';').map((part) => part.trim())
    .find((part) => part.startsWith(`${COOKIE_NAME}=`))?.slice(COOKIE_NAME.length + 1);
  if (!value) return null;

  const [expiresText, sessionId, signature, ...extra] = value.split('.');
  const expiresAt = Number(expiresText);
  if (extra.length || !Number.isSafeInteger(expiresAt)
      || expiresAt <= Math.floor(Date.now() / 1000)
      || !/^[A-Za-z0-9_-]{43}$/.test(sessionId || '') || !signature) return null;

  try {
    const expected = createHmac('sha256', sessionSecret())
      .update(`${expiresAt}.${sessionId}`).digest();
    const incoming = Buffer.from(signature, 'base64url');
    if (incoming.length !== expected.length || !timingSafeEqual(incoming, expected)) return null;
    return {
      expiresAt,
      sessionIdHash: createHash('sha256').update(sessionId).digest('hex')
    };
  } catch {
    return null;
  }
}

export function verifyAdminPassword(password) {
  const expected = process.env.ADMIN_PASSWORD;
  if (!expected || expected.length < 16) {
    const error = new Error('Admin password configuration is missing.');
    error.code = 'CONFIG_MISSING';
    throw error;
  }
  return constantTimeEqual(password, expected);
}

export async function createAdminCookie(request) {
  const expiresAt = Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS;
  const sessionId = randomBytes(32).toString('base64url');
  const sessionIdHash = createHash('sha256').update(sessionId).digest('hex');
  await dbRpc('create_admin_session', {
    p_session_id_hash: sessionIdHash,
    p_expires_at: new Date(expiresAt * 1000).toISOString()
  });
  const signature = createHmac('sha256', sessionSecret())
    .update(`${expiresAt}.${sessionId}`).digest('base64url');
  const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : '';
  return `${COOKIE_NAME}=${expiresAt}.${sessionId}.${signature}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${SESSION_TTL_SECONDS}${secure}`;
}

export function clearAdminCookie(request) {
  const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : '';
  return `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${secure}`;
}

export async function hasAdminSession(request) {
  const session = parseSessionCookie(request);
  if (!session) return false;
  return dbRpc('admin_session_is_valid', { p_session_id_hash: session.sessionIdHash });
}

export async function revokeAdminSession(request) {
  const session = parseSessionCookie(request);
  if (!session) return;
  await dbRpc('revoke_admin_session', { p_session_id_hash: session.sessionIdHash });
}

export async function requireAdminSession(request) {
  if (!await hasAdminSession(request)) throw new HttpError(401, 'Admin sign-in is required.');
}
