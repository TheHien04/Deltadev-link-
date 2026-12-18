export function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store, max-age=0',
      'x-content-type-options': 'nosniff',
      ...headers
    }
  });
}

export async function readJson(request, maxBytes = 32_000) {
  const declaredLength = Number(request.headers.get('content-length') || 0);
  if (declaredLength > maxBytes) throw new HttpError(413, 'Request is too large.');
  const raw = await request.text();
  if (new TextEncoder().encode(raw).byteLength > maxBytes) throw new HttpError(413, 'Request is too large.');
  try {
    return raw ? JSON.parse(raw) : {};
  } catch {
    throw new HttpError(400, 'Request body must be valid JSON.');
  }
}

export function requireMethod(request, allowed) {
  if (!allowed.includes(request.method)) {
    throw new HttpError(405, 'Method not allowed.', { allow: allowed.join(', ') });
  }
}

export function requireSameOrigin(request) {
  const origin = request.headers.get('origin');
  if (!origin) throw new HttpError(403, 'Request origin could not be verified.');

  const requestUrl = new URL(request.url);
  const configuredOrigin = process.env.SITE_ORIGIN;
  const allowed = new Set([requestUrl.origin]);
  let originUrl;
  try {
    originUrl = new URL(origin).origin;
    if (configuredOrigin) allowed.add(new URL(configuredOrigin).origin);
  } catch {
    throw new HttpError(403, 'Request origin could not be verified.');
  }
  if (!allowed.has(originUrl)) throw new HttpError(403, 'Request origin could not be verified.');
}

export class HttpError extends Error {
  constructor(status, message, headers = {}, code = null) {
    super(message);
    this.status = status;
    this.headers = headers;
    this.code = code;
  }
}

export function handleError(error) {
  if (error instanceof HttpError) {
    const payload = { error: error.message };
    if (error.code) payload.code = error.code;
    return json(payload, error.status, error.headers);
  }
  console.error('[api] Request failed:', error?.code || error?.status || 'Internal error');
  if (error?.code === 'CONFIG_MISSING') return json({ error: 'Order services are not configured yet.', code: 'SERVICE_NOT_CONFIGURED' }, 503);
  if (error?.code === 'ORDER_NOT_FOUND') return json({ error: 'Order was not found.', code: 'ORDER_NOT_FOUND' }, 404);
  if (error?.code === 'INVENTORY_NOT_CONFIGURED_OR_INSUFFICIENT') return json({ error: 'Set enough available stock before confirming this order.' }, 409);
  if (error?.code === 'DELIVERY_FEE_REQUIRED') return json({ error: 'Enter the delivery fee before confirming this order.' }, 409);
  if (error?.code === 'ORDER_TOTAL_LOCKED') return json({ error: 'The confirmed total is locked. Use the audited adjustment action and enter a reason to change it.' }, 409);
  if (error?.code === 'INSUFFICIENT_STOCK') return json({ error: 'One or more products are no longer available in the requested quantity.' }, 409);
  if (error?.code === 'PRODUCT_UNAVAILABLE') return json({ error: 'One or more products are unavailable.' }, 409);
  if (error?.code === 'INVALID_STATUS_TRANSITION') return json({ error: 'This order status change is not allowed.' }, 409);
  if (error?.code === 'INVALID_PAYMENT_TRANSITION') return json({ error: 'This payment status change is not allowed. Paid orders can only be marked refunded, and refunded orders are final.' }, 409);
  if (error?.code === 'ORDER_TOTAL_NOT_CONFIRMED') return json({ error: 'Confirm the final order total before recording payment.' }, 409);
  if (error?.code === 'ORDER_PAYMENT_ALREADY_SETTLED') return json({ error: 'A settled or refunded order cannot have its confirmed total changed.' }, 409);
  if (error?.code === 'ORDER_NOT_ADJUSTABLE') return json({ error: 'A cancelled order cannot have its confirmed total changed.' }, 409);
  if (error?.code === 'NO_ADJUSTMENT_REQUIRED') return json({ error: 'The new delivery fee is the same as the current fee.' }, 409);
  if (error?.code === 'INVALID_ADJUSTMENT_REASON') return json({ error: 'Enter an adjustment reason between 8 and 500 characters.' }, 400);
  if (error?.code === 'INVENTORY_RESERVATION_MISSING') return json({ error: 'The order has no valid inventory reservation.' }, 409);
  if (error?.code === 'PRODUCT_NOT_FOUND_OR_BELOW_RESERVED_STOCK') return json({ error: 'Product was not found or stock is below units already reserved.' }, 409);
  if (error?.code === 'IDEMPOTENCY_CONFLICT') return json({ error: 'This order request could not be safely retried.' }, 409);
  if (error?.code === 'PRIVACY_CONSENT_REQUIRED') return json({ error: 'Consent is required to store the order request.' }, 400);
  if ((typeof error?.code === 'string' && error.code.startsWith('INVALID_')) || error?.code === 'DUPLICATE_PRODUCT') return json({ error: 'Some order details are invalid. Review the form and try again.' }, 400);
  if (error?.status === 401 || error?.status === 403 || error?.status >= 500) return json({ error: 'The order service is temporarily unavailable. Please try again or contact the shop.' }, 503);
  return json({ error: 'The request could not be completed. Please try again or contact the shop.' }, 500);
}
