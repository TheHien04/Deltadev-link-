import { handleApiRequest } from '../server/api/handler.js';
import { normalizeClientIp, setTrustedClientIp } from '../server/api/client-ip.js';

async function getRequestBody(request) {
  if (['GET', 'HEAD'].includes(request.method)) return undefined;
  if (request.body && typeof request.body === 'object' && !Buffer.isBuffer(request.body)) {
    return JSON.stringify(request.body);
  }
  if (typeof request.body === 'string') return request.body;
  const chunks = [];
  for await (const chunk of request) chunks.push(Buffer.from(chunk));
  return chunks.length ? Buffer.concat(chunks) : undefined;
}

export default async function handler(req, res) {
  const protocol = String(req.headers['x-forwarded-proto'] || 'https').split(',')[0].trim();
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || 'localhost').split(',')[0].trim();
  const body = await getRequestBody(req);
  const headers = setTrustedClientIp(new Headers(req.headers), normalizeClientIp(req.headers['x-forwarded-for']));
  const request = new Request(`${protocol}://${host}${req.url}`, {
    method: req.method,
    headers,
    body
  });
  const response = await handleApiRequest(request);
  res.statusCode = response.status;
  response.headers.forEach((value, key) => res.setHeader(key, value));
  res.end(await response.text());
}
