import { createHash, createHmac, randomInt } from 'node:crypto';
import { getTrustedClientIp } from './client-ip.js';
import { dbFilter, dbRequest, dbRpc, assertUuid } from './database.js';
import { createAdminCookie, clearAdminCookie, hasAdminSession, requireAdminSession, revokeAdminSession, verifyAdminPassword } from './admin-session.js';
import { handleError, HttpError, json, readJson, requireMethod, requireSameOrigin } from './http.js';

const PRODUCT_FIELDS = 'id,name_vi,name_en,unit,category,price_vnd,stock_on_hand,stock_reserved,active';
const ORDER_FIELDS = 'id,order_code,customer_name,phone,address,note,payment_method,payment_status,status,subtotal_vnd,delivery_fee_vnd,total_vnd,tracking_number,created_at,updated_at';

function normalizePhone(value) {
  return String(value || '').replace(/[\s().-]/g, '');
}

function publicProduct(row) {
  const stockKnown = row.stock_on_hand !== null;
  return {
    id: row.id,
    nameVi: row.name_vi,
    nameEn: row.name_en,
    unit: row.unit,
    category: row.category,
    priceVnd: Number(row.price_vnd),
    stockKnown,
    inStock: stockKnown ? Number(row.stock_on_hand) - Number(row.stock_reserved) > 0 : null
  };
}

async function handleCatalog(request) {
  requireMethod(request, ['GET']);
  const rows = await dbRequest('products?active=eq.true&order=category.asc,name_en.asc', { select: PRODUCT_FIELDS });
  return json({ products: rows.map(publicProduct) }, 200, { 'cache-control': 'no-store' });
}

function newOrderCode() {
  const dateParts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Ho_Chi_Minh', year: '2-digit', month: '2-digit', day: '2-digit'
  }).formatToParts(new Date());
  const part = (type) => dateParts.find((value) => value.type === type)?.value || '';
  const date = `${part('year')}${part('month')}${part('day')}`;
  return `DL${date}-${randomInt(100000, 999999)}`;
}

async function handleCreateOrder(request) {
  requireMethod(request, ['POST']);
  requireSameOrigin(request);
  const body = await readJson(request);
  const customer = body?.customer || {};
  const name = String(customer.name || '').trim();
  const phone = normalizePhone(customer.phone);
  const address = String(customer.address || '').trim();
  const note = String(customer.note || '').trim();
  const paymentMethod = String(body?.paymentMethod || 'COD');
  if (body?.consent !== true) throw new HttpError(400, 'Consent is required to store the order request.');
  const idempotencyKey = assertUuid(body?.idempotencyKey, 'request id');
  const trackingToken = String(body?.trackingToken || '');
  const items = Array.isArray(body?.items) ? body.items.map((item) => ({
    productId: String(item?.productId || ''),
    quantity: Number(item?.quantity)
  })) : [];

  if (name.length < 2 || name.length > 80) throw new HttpError(400, 'Enter a valid name.');
  if (!/^(0|\+84)(3|5|7|8|9)\d{8}$/.test(phone)) throw new HttpError(400, 'Enter a valid Vietnamese phone number.');
  if (address.length < 8 || address.length > 240) throw new HttpError(400, 'Enter a complete delivery address.');
  if (note.length > 500) throw new HttpError(400, 'The order note is too long.');
  if (!/^[A-Za-z0-9_-]{32,96}$/.test(trackingToken)) throw new HttpError(400, 'The tracking token is invalid. Refresh the page and try again.');
  if (!['COD', 'bank_transfer', 'momo', 'zalopay', 'vnpay'].includes(paymentMethod)) throw new HttpError(400, 'Choose an accepted payment method.');
  if (items.length < 1 || items.length > 10 || items.some((item) => !item.productId || !Number.isInteger(item.quantity))) {
    throw new HttpError(400, 'Add between one and ten valid products.');
  }

  const requestUrl = new URL(request.url);
  let trackingOrigin;
  try {
    const configuredOrigin = process.env.SITE_ORIGIN || (process.env.NODE_ENV === 'development' ? requestUrl.origin : '');
    if (!configuredOrigin) throw new Error('Missing site origin.');
    trackingOrigin = new URL(configuredOrigin);
    const isLocalOrigin = ['localhost', '127.0.0.1'].includes(trackingOrigin.hostname);
    if ((!isLocalOrigin && trackingOrigin.protocol !== 'https:') || !['https:', 'http:'].includes(trackingOrigin.protocol) || trackingOrigin.pathname !== '/' || trackingOrigin.search || trackingOrigin.hash) {
      throw new Error('Invalid site origin.');
    }
  } catch {
    throw new HttpError(503, 'The public site origin is not configured correctly.', {}, 'SERVICE_NOT_CONFIGURED');
  }

  const rateSecret = process.env.ADMIN_SESSION_SECRET;
  if (!rateSecret || rateSecret.length < 32) {
    throw new HttpError(503, 'Order services are not configured yet.', {}, 'SERVICE_NOT_CONFIGURED');
  }
  const remoteAddress = getTrustedClientIp(request);
  const rateKey = createHmac('sha256', rateSecret).update(`order:${remoteAddress}`).digest('hex');
  const orderRateAllowed = await dbRpc('allow_storefront_order', { p_ip_digest: rateKey });
  if (!orderRateAllowed) throw new HttpError(429, 'Too many order requests from this network. Please contact the shop.');

  const trackingHash = createHash('sha256').update(trackingToken).digest('hex');
  const result = await dbRpc('create_storefront_order', {
    p_order_code: newOrderCode(),
    p_idempotency_key: idempotencyKey,
    p_tracking_token_hash: trackingHash,
    p_customer_name: name,
    p_phone: phone,
    p_address: address,
    p_note: note,
    p_payment_method: paymentMethod,
    p_privacy_consent: true,
    p_items: items
  });

  const trackingUrl = new URL('/track-order.html', trackingOrigin.origin);
  trackingUrl.hash = new URLSearchParams({ code: result.code, token: trackingToken }).toString();
  return json({
    order: {
      code: result.code,
      status: result.status,
      subtotalVnd: Number(result.subtotalVnd),
      createdAt: result.createdAt
    },
    trackingUrl: trackingUrl.toString()
  }, 201);
}

async function handleTrackOrder(request) {
  requireMethod(request, ['POST']);
  requireSameOrigin(request);
  const body = await readJson(request, 4_000);
  const code = String(body?.code || '');
  const token = String(body?.token || '');
  if (!/^DL\d{6}-\d{6}$/.test(code) || !/^[A-Za-z0-9_-]{32,96}$/.test(token)) {
    throw new HttpError(400, 'Use the private tracking link sent after your order request.');
  }
  const tokenHash = createHash('sha256').update(token).digest('hex');
  const rows = await dbRequest(
    `orders?order_code=eq.${dbFilter(code)}&tracking_token_hash=eq.${dbFilter(tokenHash)}&limit=1`,
    { select: ORDER_FIELDS }
  );
  const order = rows[0];
  if (!order) {
    const error = new Error('Order was not found.');
    error.code = 'ORDER_NOT_FOUND';
    throw error;
  }
  const [items, events] = await Promise.all([
    dbRequest(`order_items?order_id=eq.${dbFilter(order.id)}&order=id.asc`, {
      select: 'product_name_vi,product_name_en,unit,unit_price_vnd,quantity,line_total_vnd'
    }),
    dbRequest(`order_events?order_id=eq.${dbFilter(order.id)}&order=created_at.asc,id.asc`, {
      select: 'event_type,message_vi,message_en,created_at'
    })
  ]);

  return json({
    order: {
      code: order.order_code,
      status: order.status,
      paymentMethod: order.payment_method,
      paymentStatus: order.payment_status,
      subtotalVnd: Number(order.subtotal_vnd),
      deliveryFeeVnd: order.delivery_fee_vnd === null ? null : Number(order.delivery_fee_vnd),
      totalVnd: order.total_vnd === null ? null : Number(order.total_vnd),
      trackingNumber: order.tracking_number,
      createdAt: order.created_at,
      updatedAt: order.updated_at,
      items: items.map((item) => ({
        nameVi: item.product_name_vi,
        nameEn: item.product_name_en,
        unit: item.unit,
        unitPriceVnd: Number(item.unit_price_vnd),
        quantity: Number(item.quantity),
        lineTotalVnd: Number(item.line_total_vnd)
      })),
      events: events.map((event) => ({
        status: event.event_type,
        messageVi: event.message_vi,
        messageEn: event.message_en,
        at: event.created_at
      }))
    }
  });
}

async function handleAdminSession(request) {
  requireMethod(request, ['GET', 'POST', 'DELETE']);
  if (request.method === 'GET') return json({ authenticated: await hasAdminSession(request) });
  requireSameOrigin(request);
  if (request.method === 'DELETE') {
    try {
      await revokeAdminSession(request);
      return json({ authenticated: false }, 200, { 'set-cookie': clearAdminCookie(request) });
    } catch {
      return json({ error: 'The session could not be revoked. Please try again.' }, 503, { 'set-cookie': clearAdminCookie(request) });
    }
  }

  const body = await readJson(request, 4_000);
  const remoteAddress = getTrustedClientIp(request);
  const sessionSecret = process.env.ADMIN_SESSION_SECRET;
  if (!sessionSecret || sessionSecret.length < 32) throw new HttpError(503, 'Admin sign-in is not configured yet.');
  const rateKey = createHmac('sha256', sessionSecret)
    .update(remoteAddress).digest('hex');
  const rateAllowed = await dbRpc('admin_login_rate_limit', { p_ip_digest: rateKey, p_action: 'attempt' });
  if (!rateAllowed) throw new HttpError(429, 'Too many sign-in attempts. Try again in 15 minutes.');
  if (!verifyAdminPassword(String(body?.password || ''))) throw new HttpError(401, 'The password is incorrect.');
  await dbRpc('admin_login_rate_limit', { p_ip_digest: rateKey, p_action: 'success' });
  return json({ authenticated: true }, 200, { 'set-cookie': await createAdminCookie(request) });
}

async function handleAdminOrders(request) {
  await requireAdminSession(request);
  if (request.method === 'GET') {
    const url = new URL(request.url);
    const requestedLimit = Number(url.searchParams.get('limit') || 50);
    const limit = Number.isFinite(requestedLimit) ? Math.min(100, Math.max(1, Math.floor(requestedLimit))) : 50;
    const status = url.searchParams.get('status');
    const filter = status && ['pending_confirmation', 'confirmed', 'processing', 'out_for_delivery', 'delivered', 'cancelled'].includes(status)
      ? `&status=eq.${dbFilter(status)}` : '';
    const orders = await dbRequest(`orders?order=created_at.desc&limit=${limit}${filter}`, { select: ORDER_FIELDS });
    const ids = orders.map((order) => order.id);
    let items = [];
    let adjustments = [];
    if (ids.length) {
      const idList = `(${ids.map((id) => id).join(',')})`;
      [items, adjustments] = await Promise.all([
        dbRequest(`order_items?order_id=in.${encodeURIComponent(idList)}&order=id.asc`, {
          select: 'order_id,product_name_vi,product_name_en,unit,unit_price_vnd,quantity,line_total_vnd'
        }),
        dbRequest(`order_admin_adjustments?order_id=in.${encodeURIComponent(idList)}&order=created_at.desc,id.desc`, {
          select: 'order_id,previous_delivery_fee_vnd,new_delivery_fee_vnd,previous_total_vnd,new_total_vnd,reason,created_at'
        })
      ]);
    }
    return json({ orders: orders.map((order) => ({
      id: order.id,
      code: order.order_code,
      customerName: order.customer_name,
      phone: order.phone,
      address: order.address,
      note: order.note,
      paymentMethod: order.payment_method,
      paymentStatus: order.payment_status,
      status: order.status,
      subtotalVnd: Number(order.subtotal_vnd),
      deliveryFeeVnd: order.delivery_fee_vnd === null ? null : Number(order.delivery_fee_vnd),
      totalVnd: order.total_vnd === null ? null : Number(order.total_vnd),
      trackingNumber: order.tracking_number,
      createdAt: order.created_at,
      adjustments: adjustments.filter((entry) => entry.order_id === order.id).map((entry) => ({
        previousDeliveryFeeVnd: Number(entry.previous_delivery_fee_vnd),
        newDeliveryFeeVnd: Number(entry.new_delivery_fee_vnd),
        previousTotalVnd: Number(entry.previous_total_vnd),
        newTotalVnd: Number(entry.new_total_vnd),
        reason: entry.reason,
        createdAt: entry.created_at
      })),
      items: items.filter((item) => item.order_id === order.id).map((item) => ({
        nameVi: item.product_name_vi, nameEn: item.product_name_en,
        unit: item.unit, quantity: Number(item.quantity),
        unitPriceVnd: Number(item.unit_price_vnd), lineTotalVnd: Number(item.line_total_vnd)
      }))
    })) });
  }

  requireMethod(request, ['PATCH']);
  requireSameOrigin(request);
  const body = await readJson(request);
  const id = assertUuid(body?.id, 'order id');
  if (Object.hasOwn(body || {}, 'adjustmentReason')) {
    const feeValue = body?.deliveryFeeVnd;
    const feeText = typeof feeValue === 'string' ? feeValue.trim() : null;
    const deliveryFeeVnd = typeof feeValue === 'number'
      ? feeValue
      : feeText !== null && feeText !== '' ? Number(feeText) : Number.NaN;
    const reason = typeof body.adjustmentReason === 'string' ? body.adjustmentReason.trim() : '';
    if (feeValue === null || feeValue === undefined || !Number.isSafeInteger(deliveryFeeVnd) || deliveryFeeVnd < 0) {
      throw new HttpError(400, 'Enter a valid new delivery fee.');
    }
    if (reason.length < 8 || reason.length > 500) {
      throw new HttpError(400, 'Enter an adjustment reason between 8 and 500 characters.');
    }
    const order = await dbRpc('admin_adjust_confirmed_delivery_fee', {
      p_order_id: id,
      p_new_delivery_fee_vnd: deliveryFeeVnd,
      p_reason: reason
    });
    return json({ order });
  }
  const deliveryFeeVnd = body?.deliveryFeeVnd === '' || body?.deliveryFeeVnd === undefined || body?.deliveryFeeVnd === null
    ? null : Number(body.deliveryFeeVnd);
  if (deliveryFeeVnd !== null && (!Number.isSafeInteger(deliveryFeeVnd) || deliveryFeeVnd < 0)) {
    throw new HttpError(400, 'Delivery fee must be a whole number greater than or equal to zero.');
  }
  const result = await dbRpc('admin_update_order', {
    p_order_id: id,
    p_new_status: String(body?.status || ''),
    p_delivery_fee_vnd: deliveryFeeVnd,
    p_payment_status: body?.paymentStatus ? String(body.paymentStatus) : null,
    p_tracking_number: body?.trackingNumber ? String(body.trackingNumber).slice(0, 80) : null
  });
  return json({ order: result });
}

async function handleAdminInventory(request) {
  await requireAdminSession(request);
  if (request.method === 'GET') {
    const products = await dbRequest('products?order=name_vi.asc', { select: PRODUCT_FIELDS });
    return json({ products: products.map((product) => ({
      id: product.id,
      nameVi: product.name_vi,
      nameEn: product.name_en,
      unit: product.unit,
      priceVnd: Number(product.price_vnd),
      active: product.active,
      stockOnHand: product.stock_on_hand === null ? null : Number(product.stock_on_hand),
      stockReserved: Number(product.stock_reserved)
    })) });
  }
  requireMethod(request, ['PATCH']);
  requireSameOrigin(request);
  const body = await readJson(request, 4_000);
  if (!Number.isSafeInteger(body?.stockOnHand) || body.stockOnHand < 0 || body.stockOnHand > 2_147_483_647) {
    throw new HttpError(400, 'Stock must be a whole number between zero and 2,147,483,647.');
  }
  const result = await dbRpc('admin_update_inventory', {
    p_product_id: String(body?.productId || ''),
    p_stock_on_hand: body.stockOnHand
  });
  return json({ product: {
    id: result.id,
    stockOnHand: Number(result.stock_on_hand),
    stockReserved: Number(result.stock_reserved),
    updatedAt: result.updated_at
  } });
}

async function dispatch(request) {
  const path = new URL(request.url).pathname.replace(/\/+$/, '') || '/';
  if (path === '/api/health' && request.method === 'GET') {
    const configured = Boolean(
      process.env.SUPABASE_URL && process.env.SUPABASE_SECRET_KEY && process.env.SITE_ORIGIN
      && process.env.ADMIN_PASSWORD?.length >= 16 && process.env.ADMIN_SESSION_SECRET?.length >= 32
    );
    return json({ status: 'ok', orderBackendConfigured: configured });
  }
  if (path === '/api/catalog') return handleCatalog(request);
  if (path === '/api/orders' && request.method === 'POST') return handleCreateOrder(request);
  if (path === '/api/orders/track') return handleTrackOrder(request);
  if (path === '/api/admin/session') return handleAdminSession(request);
  if (path === '/api/admin/orders') return handleAdminOrders(request);
  if (path === '/api/admin/inventory') return handleAdminInventory(request);
  if (path.startsWith('/api/payments/')) throw new HttpError(503, 'Online gateway credentials are not configured yet.');
  throw new HttpError(404, 'API route not found.', {}, 'API_ROUTE_NOT_FOUND');
}

export async function handleApiRequest(request) {
  try {
    return await dispatch(request);
  } catch (error) {
    return handleError(error);
  }
}
