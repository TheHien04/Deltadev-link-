import { handleApiRequest } from '../../server/api/handler.js';
import { setTrustedClientIp } from '../../server/api/client-ip.js';

export async function handler(event, context) {
  const originalPath = event.headers?.['x-nf-original-path'] || event.path || '/api/health';
  const functionPrefix = '/.netlify/functions/api';
  const routePath = originalPath.startsWith(functionPrefix)
    ? `/api${originalPath.slice(functionPrefix.length) || ''}`
    : originalPath;
  const host = event.headers?.host || event.headers?.Host || 'localhost';
  const protocol = (event.headers?.['x-forwarded-proto'] || 'https').split(',')[0];
  const query = new URLSearchParams(event.queryStringParameters || {});
  const url = new URL(`${routePath}${query.size ? `?${query}` : ''}`, `${protocol}://${host}`);
  const headers = setTrustedClientIp(new Headers(event.headers || {}), context?.ip);
  const body = event.body
    ? (event.isBase64Encoded ? Buffer.from(event.body, 'base64').toString('utf8') : event.body)
    : undefined;
  const request = new Request(url, { method: event.httpMethod || 'GET', headers, body });
  const response = await handleApiRequest(request);
  const responseHeaders = Object.fromEntries(response.headers.entries());
  return {
    statusCode: response.status,
    headers: responseHeaders,
    body: await response.text(),
    isBase64Encoded: false
  };
}
