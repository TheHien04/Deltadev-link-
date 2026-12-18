import { isIP } from 'node:net';

const TRUSTED_CLIENT_IP_HEADER = 'x-deltadev-client-ip';

export function normalizeClientIp(value) {
  if (typeof value !== 'string') return null;
  const address = value.trim();
  return address.length <= 45 && isIP(address) ? address : null;
}

export function getTrustedClientIp(request) {
  return normalizeClientIp(request.headers.get(TRUSTED_CLIENT_IP_HEADER)) || 'unknown';
}

export function setTrustedClientIp(headers, value) {
  headers.set(TRUSTED_CLIENT_IP_HEADER, normalizeClientIp(value) || 'unknown');
  return headers;
}
