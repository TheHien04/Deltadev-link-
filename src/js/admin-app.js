import { getPaymentMethodLabel } from './services/PaymentMethods.js';

const money = (amount) => amount === null || amount === undefined
  ? 'Chờ shop xác nhận'
  : new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND', maximumFractionDigits: 0 }).format(amount);

const statusLabels = {
  pending_confirmation: 'Chờ xác nhận',
  confirmed: 'Đã xác nhận',
  processing: 'Đang chuẩn bị',
  out_for_delivery: 'Đang giao',
  delivered: 'Đã giao',
  cancelled: 'Đã hủy'
};
const paymentLabels = { unpaid: 'Chưa thanh toán', pending: 'Chờ thanh toán', paid: 'Đã thanh toán', failed: 'Thất bại', refunded: 'Đã hoàn tiền' };
const nextStatuses = {
  pending_confirmation: ['pending_confirmation', 'confirmed', 'cancelled'],
  confirmed: ['confirmed', 'processing', 'cancelled'],
  processing: ['processing', 'out_for_delivery', 'cancelled'],
  out_for_delivery: ['out_for_delivery', 'delivered'],
  delivered: ['delivered'],
  cancelled: ['cancelled']
};
const nextPaymentStatuses = {
  unpaid: ['unpaid', 'pending', 'paid', 'failed'],
  pending: ['pending', 'unpaid', 'paid', 'failed'],
  failed: ['failed', 'unpaid', 'pending', 'paid'],
  paid: ['paid', 'refunded'],
  refunded: ['refunded']
};

async function api(path, options = {}) {
  const response = await fetch(path, {
    credentials: 'same-origin',
    cache: 'no-store',
    ...options,
    headers: { accept: 'application/json', ...(options.body ? { 'content-type': 'application/json' } : {}), ...options.headers }
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(payload.error || 'Không thể kết nối dịch vụ quản trị.');
    error.status = response.status;
    throw error;
  }
  return payload;
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

class AdminApp {
  constructor() {
    this.root = document.getElementById('adminContent');
    this.orders = [];
    this.products = [];
  }

  async init() {
    try {
      const session = await api('/api/admin/session');
      if (!session.authenticated) return this.renderLogin();
      this.renderDashboard();
      await this.refresh();
    } catch (error) {
      this.renderLogin(error.message);
    }
  }

  renderLogin(message = '') {
    this.root.replaceChildren();
    const panel = element('main', 'admin-login');
    const brand = element('div', 'admin-brand');
    const mark = document.createElement('img');
    mark.src = '/src/assets/images/delta-mekong-buffalo.webp';
    mark.alt = '';
    mark.width = 48;
    mark.height = 48;
    const brandText = element('div');
    brandText.append(element('p', 'eyebrow', 'DELTADEV LINK · QUẢN TRỊ'));
    brand.append(mark, brandText);
    panel.append(brand);
    panel.append(element('h1', '', 'Đăng nhập quản trị'));
    panel.append(element('p', 'muted', 'Đơn hàng và tồn kho được tải trực tiếp từ hệ thống lưu trữ của shop.'));
    const form = element('form', 'login-form');
    const label = element('label', '', 'Mật khẩu quản trị');
    const input = element('input');
    input.type = 'password';
    input.name = 'password';
    input.autocomplete = 'current-password';
    input.required = true;
    label.append(input);
    const status = element('p', 'status error');
    status.hidden = !message;
    status.textContent = message;
    const submit = element('button', 'button primary', 'Đăng nhập');
    submit.type = 'submit';
    form.append(label, status, submit);
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      submit.disabled = true;
      status.hidden = true;
      try {
        await api('/api/admin/session', { method: 'POST', body: JSON.stringify({ password: input.value }) });
        await this.init();
      } catch (error) {
        status.textContent = error.message;
        status.hidden = false;
      } finally {
        submit.disabled = false;
      }
    });
    panel.append(form);
    const back = element('a', 'back-link', '← Về trang sản phẩm');
    back.href = '/index.html';
    panel.append(back);
    this.root.append(panel);
  }

  renderDashboard() {
    this.root.innerHTML = `
      <main class="admin-shell">
        <header class="admin-header">
          <div class="admin-brand"><img src="/src/assets/images/delta-mekong-buffalo.webp" alt="" width="48" height="48"><div><p class="eyebrow">DELTADEV LINK · VẬN HÀNH</p><h1>Quản lý cửa hàng</h1><p class="muted">Đơn, phí giao, thanh toán và tồn kho</p></div></div>
          <button id="adminLogout" class="button secondary" type="button">Đăng xuất</button>
        </header>
        <p id="adminStatus" class="status" role="status" aria-live="polite" hidden></p>
        <section class="admin-section">
          <div class="section-head"><div><h2>Đơn hàng</h2><p class="muted">Shop xác nhận phí giao, tổng tiền và thanh toán thủ công.</p></div><button id="adminRefresh" class="button secondary" type="button">Tải lại</button></div>
          <div id="ordersList" class="orders-list" aria-live="polite"></div>
        </section>
        <section class="admin-section">
          <div class="section-head"><div><h2>Tồn kho</h2><p class="muted">Nhập số lượng thực tế trước khi xác nhận đơn.</p></div></div>
          <div id="inventoryList" class="inventory-list"></div>
        </section>
      </main>`;
    document.getElementById('adminRefresh').addEventListener('click', () => this.refresh());
    document.getElementById('adminLogout').addEventListener('click', () => this.logout());
  }

  async refresh() {
    this.setStatus('Đang tải dữ liệu…', 'info');
    try {
      const [orders, inventory] = await Promise.all([
        api('/api/admin/orders?limit=100'),
        api('/api/admin/inventory')
      ]);
      this.orders = orders.orders || [];
      this.products = inventory.products || [];
      this.renderOrders();
      this.renderInventory();
      this.setStatus(`Đã tải ${this.orders.length} đơn hàng.`, 'success');
    } catch (error) {
      if (error.status === 401) return this.renderLogin('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.');
      this.setStatus(error.message, 'error');
    }
  }

  renderOrders() {
    const host = document.getElementById('ordersList');
    host.replaceChildren();
    if (!this.orders.length) {
      host.append(element('p', 'empty-state', 'Chưa có yêu cầu đặt hàng nào.'));
      return;
    }
    for (const order of this.orders) host.append(this.orderCard(order));
  }

  orderCard(order) {
    const card = element('article', 'order-card');
    const head = element('div', 'order-head');
    const title = element('div');
    title.append(element('h3', '', order.code));
    title.append(element('p', 'muted', `${new Date(order.createdAt).toLocaleString('vi-VN')} · ${statusLabels[order.status] || order.status}`));
    head.append(title, element('span', 'status-pill', statusLabels[order.status] || order.status));
    card.append(head);

    const customer = element('div', 'order-customer');
    customer.append(element('strong', '', order.customerName));
    const phone = element('a', '', order.phone);
    phone.href = `tel:${encodeURIComponent(order.phone)}`;
    const zaloPhone = order.phone.startsWith('0') ? `84${order.phone.slice(1)}` : order.phone.replace(/^\+/, '');
    const zalo = element('a', '', 'Mở Zalo');
    zalo.href = `https://zalo.me/${encodeURIComponent(zaloPhone)}`;
    zalo.target = '_blank';
    zalo.rel = 'noopener noreferrer';
    customer.append(phone, zalo, element('p', '', order.address));
    if (order.note) customer.append(element('p', 'muted', `Ghi chú: ${order.note}`));
    card.append(customer);

    const items = element('ul', 'order-items');
    for (const item of order.items || []) {
      items.append(element('li', '', `${item.nameVi} × ${item.quantity} ${item.unit} — ${money(item.lineTotalVnd)}`));
    }
    card.append(items);
    card.append(element('p', 'order-subtotal', `Tạm tính: ${money(order.subtotalVnd)} · Thanh toán: ${getPaymentMethodLabel(order.paymentMethod, 'vi')}`));
    if (order.adjustments?.length) {
      const history = element('section', 'order-adjustments');
      history.append(element('strong', '', 'Lịch sử điều chỉnh phí giao'));
      const list = element('ul', 'order-items');
      for (const adjustment of order.adjustments) {
        const entry = element('li');
        entry.append(element('span', '', `Phí giao ${money(adjustment.previousDeliveryFeeVnd)} → ${money(adjustment.newDeliveryFeeVnd)} · Tổng ${money(adjustment.previousTotalVnd)} → ${money(adjustment.newTotalVnd)} · ${new Date(adjustment.createdAt).toLocaleString('vi-VN')}`));
        entry.append(element('p', 'muted', `Lý do: ${adjustment.reason}`));
        list.append(entry);
      }
      history.append(list);
      card.append(history);
    }

    const form = element('form', 'order-update-form');
    form.dataset.orderId = order.id;
    const statusField = this.selectField('Trạng thái đơn', 'status', nextStatuses[order.status] || [order.status], statusLabels, order.status);
    const feeField = this.inputField(order.totalVnd === null ? 'Phí giao (VNĐ)' : 'Phí giao (đã chốt)', 'deliveryFeeVnd', order.deliveryFeeVnd ?? '', 'number');
    feeField.input.min = '0';
    feeField.input.step = '1';
    feeField.input.inputMode = 'numeric';
    feeField.input.placeholder = 'Xác nhận với khách';
    feeField.input.readOnly = order.totalVnd !== null;
    if (feeField.input.readOnly) feeField.input.setAttribute('aria-label', 'Phí giao đã chốt; dùng chức năng điều chỉnh có ghi lý do nếu cần sửa');
    const paymentField = this.selectField('Thanh toán', 'paymentStatus', nextPaymentStatuses[order.paymentStatus] || [order.paymentStatus], paymentLabels, order.paymentStatus);
    const trackingField = this.inputField('Mã vận đơn (nếu có)', 'trackingNumber', order.trackingNumber || '', 'text');
    trackingField.input.maxLength = 80;
    const total = element('p', 'computed-total', `Tổng hiện tại: ${money(order.totalVnd)}`);
    feeField.input.addEventListener('input', () => {
      const fee = feeField.input.value === '' ? null : Number(feeField.input.value);
      total.textContent = `Tổng dự kiến: ${fee === null ? 'chờ xác nhận phí giao' : money(order.subtotalVnd + fee)}`;
    });
    const status = element('p', 'form-status');
    status.hidden = true;
    const save = element('button', 'button primary', 'Lưu cập nhật');
    save.type = 'submit';
    form.append(statusField.wrapper, feeField.wrapper, paymentField.wrapper, trackingField.wrapper, total, status, save);
    if (order.totalVnd !== null && !['paid', 'refunded'].includes(order.paymentStatus) && order.status !== 'cancelled') {
      const adjustmentFee = this.inputField('Phí giao mới (VNĐ)', 'adjustmentDeliveryFeeVnd', order.deliveryFeeVnd, 'number');
      adjustmentFee.input.min = '0';
      adjustmentFee.input.step = '1';
      adjustmentFee.input.inputMode = 'numeric';
      const adjustmentReason = this.inputField('Lý do điều chỉnh (8–500 ký tự)', 'adjustmentReason', '', 'text');
      adjustmentReason.input.maxLength = 500;
      for (const input of [adjustmentFee.input, adjustmentReason.input]) {
        input.addEventListener('keydown', (event) => {
          if (event.key === 'Enter') event.preventDefault();
        });
      }
      const adjustmentStatus = element('p', 'form-status');
      adjustmentStatus.hidden = true;
      const adjustButton = element('button', 'button secondary', 'Điều chỉnh phí và tổng tiền đã chốt');
      adjustButton.type = 'button';
      const updateAdjustmentButton = () => {
        const feeText = adjustmentFee.input.value.trim();
        const fee = feeText === '' ? Number.NaN : Number(feeText);
        const reasonLength = adjustmentReason.input.value.trim().length;
        adjustButton.disabled = !Number.isSafeInteger(fee) || fee < 0 || fee === order.deliveryFeeVnd || reasonLength < 8 || reasonLength > 500;
      };
      adjustmentFee.input.addEventListener('input', updateAdjustmentButton);
      adjustmentReason.input.addEventListener('input', updateAdjustmentButton);
      updateAdjustmentButton();
      form.append(adjustmentFee.wrapper, adjustmentReason.wrapper, adjustmentStatus, adjustButton);
      adjustButton.addEventListener('click', async () => {
        const feeValue = adjustmentFee.input.value.trim();
        const newFee = feeValue === '' ? Number.NaN : Number(feeValue);
        const reason = adjustmentReason.input.value.trim();
        if (!Number.isSafeInteger(newFee) || newFee < 0 || reason.length < 8 || reason.length > 500) {
          adjustmentStatus.textContent = 'Nhập phí giao hợp lệ và lý do dài từ 8 đến 500 ký tự.';
          adjustmentStatus.className = 'form-status error';
          adjustmentStatus.hidden = false;
          return;
        }
        if (!window.confirm(`Xác nhận điều chỉnh tổng tiền đơn ${order.code}? Thao tác sẽ được lưu vào lịch sử.`)) return;
        adjustButton.disabled = true;
        adjustmentStatus.hidden = true;
        try {
          await api('/api/admin/orders', {
            method: 'PATCH',
            body: JSON.stringify({ id: order.id, deliveryFeeVnd: newFee, adjustmentReason: reason })
          });
          adjustmentStatus.textContent = 'Đã lưu điều chỉnh và lý do. Hãy báo khách mức mới qua Zalo.';
          adjustmentStatus.className = 'form-status success';
          adjustmentStatus.hidden = false;
          await this.refresh();
        } catch (error) {
          adjustmentStatus.textContent = error.message;
          adjustmentStatus.className = 'form-status error';
          adjustmentStatus.hidden = false;
        } finally {
          updateAdjustmentButton();
        }
      });
    }
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      save.disabled = true;
      status.hidden = true;
      const fee = feeField.input.value.trim();
      try {
        await api('/api/admin/orders', {
          method: 'PATCH',
          body: JSON.stringify({
            id: order.id,
            status: statusField.input.value,
            deliveryFeeVnd: fee === '' ? null : Number(fee),
            paymentStatus: paymentField.input.value === order.paymentStatus ? null : paymentField.input.value,
            trackingNumber: trackingField.input.value.trim() || null
          })
        });
        status.textContent = 'Đã lưu cập nhật.';
        status.className = 'form-status success';
        status.hidden = false;
        await this.refresh();
      } catch (error) {
        status.textContent = error.message;
        status.className = 'form-status error';
        status.hidden = false;
      } finally {
        save.disabled = false;
      }
    });
    card.append(form);
    return card;
  }

  selectField(labelText, name, values, labels, selected) {
    const wrapper = element('label', 'field');
    wrapper.append(element('span', '', labelText));
    const input = element('select');
    input.name = name;
    for (const value of values) {
      const option = element('option', '', labels[value] || value);
      option.value = value;
      option.selected = value === selected;
      input.append(option);
    }
    wrapper.append(input);
    return { wrapper, input };
  }

  inputField(labelText, name, value, type) {
    const wrapper = element('label', 'field');
    wrapper.append(element('span', '', labelText));
    const input = element('input');
    input.type = type;
    input.name = name;
    input.value = value;
    wrapper.append(input);
    return { wrapper, input };
  }

  renderInventory() {
    const host = document.getElementById('inventoryList');
    host.replaceChildren();
    for (const product of this.products) {
      const row = element('form', 'inventory-row');
      const label = element('div');
      label.append(element('strong', '', product.nameVi));
      label.append(element('p', 'muted', `${money(product.priceVnd)} / ${product.unit} · Đang giữ: ${product.stockReserved}`));
      const stock = this.inputField('Số lượng tồn', 'stockOnHand', product.stockOnHand ?? '', 'number');
      stock.input.min = '0';
      stock.input.step = '1';
      stock.input.max = '2147483647';
      stock.input.required = true;
      stock.input.inputMode = 'numeric';
      stock.input.placeholder = 'Chưa cấu hình';
      const status = element('p', 'form-status');
      status.hidden = true;
      const save = element('button', 'button secondary', 'Lưu tồn kho');
      save.type = 'submit';
      row.append(label, stock.wrapper, save, status);
      row.addEventListener('submit', async (event) => {
        event.preventDefault();
        const value = Number(stock.input.value);
        if (!Number.isSafeInteger(value) || value < 0 || value > 2147483647) {
          status.textContent = 'Nhập số nguyên từ 0 đến 2.147.483.647.';
          status.className = 'form-status error';
          status.hidden = false;
          return;
        }
        save.disabled = true;
        try {
          await api('/api/admin/inventory', { method: 'PATCH', body: JSON.stringify({ productId: product.id, stockOnHand: value }) });
          status.textContent = 'Đã cập nhật tồn kho.';
          status.className = 'form-status success';
          status.hidden = false;
          await this.refresh();
        } catch (error) {
          status.textContent = error.message;
          status.className = 'form-status error';
          status.hidden = false;
        } finally {
          save.disabled = false;
        }
      });
      host.append(row);
    }
  }

  setStatus(message, type) {
    const node = document.getElementById('adminStatus');
    if (!node) return;
    node.textContent = message;
    node.className = `status ${type}`;
    node.hidden = false;
  }

  async logout() {
    try { await api('/api/admin/session', { method: 'DELETE' }); } finally { this.renderLogin(); }
  }
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => new AdminApp().init());
else new AdminApp().init();
