const formatVnd = (amount) => new Intl.NumberFormat('vi-VN', {
  style: 'currency',
  currency: 'VND',
  maximumFractionDigits: 0
}).format(amount);

async function request(path, options = {}) {
  const response = await fetch(path, {
    credentials: 'same-origin',
    cache: 'no-store',
    referrerPolicy: 'no-referrer',
    ...options,
    headers: {
      accept: 'application/json',
      ...(options.body ? { 'content-type': 'application/json' } : {}),
      ...options.headers
    }
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(payload?.error || 'Could not reach the shop service.');
    error.status = response.status;
    error.code = payload?.code || null;
    throw error;
  }
  return payload;
}

function createSecureToken(byteCount = 32) {
  if (!globalThis.crypto?.getRandomValues) throw new Error('Secure order tracking is unavailable in this browser.');
  const bytes = new Uint8Array(byteCount);
  globalThis.crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function createOrderRetryContext() {
  const idempotencyKey = globalThis.crypto?.randomUUID?.();
  if (!idempotencyKey) throw new Error('Secure order submission is unavailable in this browser.');
  return { idempotencyKey, trackingToken: createSecureToken() };
}

export const storefrontApi = {
  async getCatalog() {
    return request('/api/catalog');
  },

  async createOrder({ customer, items, paymentMethod, consent }, retryContext = null) {
    const context = retryContext || createOrderRetryContext();
    if (!context.idempotencyKey) throw new Error('Secure order submission is unavailable in this browser.');
    const result = await request('/api/orders', {
      method: 'POST',
      body: JSON.stringify({
        idempotencyKey: context.idempotencyKey,
        trackingToken: context.trackingToken,
        customer,
        items,
        paymentMethod,
        consent
      })
    });
    return { ...result, retryContext: context };
  },

  async getOrder(code, token) {
    return request('/api/orders/track', {
      method: 'POST',
      body: JSON.stringify({ code, token })
    });
  }
};

export { formatVnd };
