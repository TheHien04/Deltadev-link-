import { HttpError } from './http.js';

function getDatabaseConfig() {
  const baseUrl = process.env.SUPABASE_URL?.replace(/\/+$/, '');
  const secretKey = process.env.SUPABASE_SECRET_KEY;
  if (!baseUrl || !secretKey) {
    const error = new Error('Database configuration is missing.');
    error.code = 'CONFIG_MISSING';
    throw error;
  }
  return { baseUrl, secretKey };
}

export async function dbRequest(path, { method = 'GET', body, prefer, select } = {}) {
  const { baseUrl, secretKey } = getDatabaseConfig();
  const url = new URL(`/rest/v1/${path}`, baseUrl);
  if (select) url.searchParams.set('select', select);

  const headers = {
    apikey: secretKey,
    accept: 'application/json'
  };
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (prefer) headers.prefer = prefer;

  const response = await fetch(url, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(8_000)
  });
  const responseText = await response.text();
  let data = null;
  try {
    data = responseText ? JSON.parse(responseText) : null;
  } catch {
    throw new Error('Database returned an unreadable response.');
  }
  if (!response.ok) {
    const error = new Error(data?.message || 'Database request failed.');
    error.code = typeof data?.message === 'string' && /^[A-Z][A-Z0-9_]{2,80}$/.test(data.message)
      ? data.message
      : data?.code;
    error.status = response.status;
    throw error;
  }
  return data;
}

export async function dbRpc(name, body) {
  return dbRequest(`rpc/${encodeURIComponent(name)}`, { method: 'POST', body });
}

export function dbFilter(value) {
  return encodeURIComponent(String(value));
}

export function assertUuid(value, label = 'identifier') {
  if (typeof value !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) {
    throw new HttpError(400, `Invalid ${label}.`);
  }
  return value;
}
