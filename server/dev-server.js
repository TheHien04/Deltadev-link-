import { createServer } from 'node:http';
import { readFile, realpath, stat } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { handleApiRequest } from './api/handler.js';
import { setTrustedClientIp } from './api/client-ip.js';

const projectRoot = resolve(fileURLToPath(new URL('../', import.meta.url)));
const storefrontCsp = "default-src 'self'; script-src 'self' https://unpkg.com/aos@3.0.0-beta.6/dist/aos.js https://cdnjs.cloudflare.com/ajax/libs/gsap/3.12.5/gsap.min.js https://cdnjs.cloudflare.com/ajax/libs/gsap/3.12.5/ScrollTrigger.min.js https://www.googletagmanager.com/gtag/js; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://unpkg.com/aos@3.0.0-beta.6/dist/aos.css; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: blob:; connect-src 'self' https://open.er-api.com https://www.googletagmanager.com https://www.google-analytics.com https://region1.google-analytics.com; frame-src 'none'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'; worker-src 'self'";
const adminCsp = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; frame-src 'none'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'";
const trackingCsp = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self' https://open.er-api.com; frame-src 'none'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'";
const mimeTypes = {
  '.css': 'text/css; charset=utf-8', '.html': 'text/html; charset=utf-8', '.ico': 'image/x-icon',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8', '.webmanifest': 'application/manifest+json', '.webp': 'image/webp'
};

async function loadLocalEnv() {
  try {
    const content = await readFile(resolve(projectRoot, '.env'), 'utf8');
    for (const line of content.split(/\r?\n/)) {
      const match = line.match(/^\s*(?:export\s+)?([A-Z][A-Z0-9_]*)\s*=\s*(.*?)\s*$/);
      if (!match || Object.hasOwn(process.env, match[1])) continue;
      let value = match[2];
      if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
      process.env[match[1]] = value;
    }
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}

function sendText(response, status, message) {
  response.writeHead(status, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
  response.end(message);
}

async function readBody(request, maximumBytes = 32_000) {
  const chunks = [];
  let bytes = 0;
  for await (const chunk of request) {
    bytes += chunk.length;
    if (bytes > maximumBytes) throw Object.assign(new Error('Request is too large.'), { statusCode: 413 });
    chunks.push(chunk);
  }
  return chunks.length ? Buffer.concat(chunks) : undefined;
}

async function handleApi(request, response) {
  let body;
  try {
    if (!['GET', 'HEAD'].includes(request.method)) body = await readBody(request);
  } catch (error) {
    return sendText(response, error.statusCode || 400, error.message);
  }
  const origin = `http://${request.headers.host || `127.0.0.1:${process.env.PORT || 8000}`}`;
  const headers = new Headers();
  const hopByHopHeaders = new Set(['connection', 'content-length', 'host', 'keep-alive', 'transfer-encoding', 'upgrade']);
  for (const [name, value] of Object.entries(request.headers)) {
    if (value === undefined || hopByHopHeaders.has(name.toLowerCase())) continue;
    headers.set(name, Array.isArray(value) ? value.join(', ') : value);
  }
  setTrustedClientIp(headers, request.socket.remoteAddress);
  const webRequest = new Request(new URL(request.url, origin), {
    method: request.method,
    headers,
    ...(body ? { body, duplex: 'half' } : {})
  });
  const result = await handleApiRequest(webRequest);
  response.writeHead(result.status, Object.fromEntries(result.headers.entries()));
  response.end(request.method === 'HEAD' ? undefined : await result.text());
}

async function handleStatic(request, response, url) {
  if (!['GET', 'HEAD'].includes(request.method)) return sendText(response, 405, 'Method not allowed.');
  let pathname;
  try { pathname = decodeURIComponent(url.pathname); } catch { return sendText(response, 400, 'Invalid path.'); }
  if (pathname.includes('\\') || pathname.split('/').some((part) => part.startsWith('.'))) return sendText(response, 404, 'Not found.');
  const firstSegment = pathname.split('/').filter(Boolean)[0];
  if (['api', 'server', 'database', 'netlify', 'node_modules'].includes(firstSegment)) return sendText(response, 404, 'Not found.');
  if (pathname === '/') pathname = '/index.html';
  const filePath = resolve(projectRoot, `.${pathname}`);
  if (filePath !== projectRoot && !filePath.startsWith(`${projectRoot}${sep}`)) return sendText(response, 404, 'Not found.');
  let actualPath;
  try { actualPath = await realpath(filePath); } catch { return sendText(response, 404, 'Not found.'); }
  if (actualPath !== projectRoot && !actualPath.startsWith(`${projectRoot}${sep}`)) return sendText(response, 404, 'Not found.');
  let fileInfo;
  try { fileInfo = await stat(actualPath); } catch { return sendText(response, 404, 'Not found.'); }
  if (!fileInfo.isFile()) return sendText(response, 404, 'Not found.');
  const content = await readFile(actualPath);
  const pageCsp = pathname === '/admin.html' ? adminCsp : pathname === '/track-order.html' ? trackingCsp : storefrontCsp;
  response.writeHead(200, {
    'content-type': mimeTypes[extname(actualPath).toLowerCase()] || 'application/octet-stream',
    'content-length': content.length,
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    'x-frame-options': 'SAMEORIGIN',
    'referrer-policy': 'no-referrer',
    'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
    'content-security-policy': pageCsp
  });
  response.end(request.method === 'HEAD' ? undefined : content);
}

await loadLocalEnv();
const port = Number(process.env.PORT || 8000);
const server = createServer((request, response) => {
  const url = new URL(request.url || '/', `http://${request.headers.host || `127.0.0.1:${port}`}`);
  if (url.pathname.startsWith('/api/')) {
    handleApi(request, response).catch((error) => {
      console.error('[dev-server] API adapter error:', error.message);
      sendText(response, 500, 'The local API request failed.');
    });
  } else {
    handleStatic(request, response, url).catch((error) => {
      console.error('[dev-server] Static request error:', error.message);
      sendText(response, 500, 'The local page could not be served.');
    });
  }
});

server.listen(port, '127.0.0.1', () => {
  process.env.SITE_ORIGIN ||= `http://localhost:${port}`;
  console.log(`DeltaDev Link running at http://localhost:${port}`);
  console.log('Order API: configured only when the Supabase and admin environment variables are set.');
});
