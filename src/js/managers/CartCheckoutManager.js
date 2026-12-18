/**
 * Submits cart orders and handles retry and manual Zalo handoff states.
 * @module managers/CartCheckoutManager
 */

import { storefrontApi, createOrderRetryContext } from '../services/StorefrontApi.js';
import { getPaymentMethodLabel } from '../services/PaymentMethods.js';
import { copyTextToClipboard, showOrderHandoffFallback } from '../components/OrderHandoffDialog.js';

export default class CartCheckoutManager {
  constructor({ getCart, getLanguage, config, formatPrice, removeOrderedItems, onFinish }) {
    this.getCart = getCart;
    this.getLanguage = getLanguage;
    this.config = config;
    this.formatPrice = formatPrice;
    this.removeOrderedItems = removeOrderedItems;
    this.onFinish = onFinish;
    this.retryContext = null;
    this.payloadFingerprint = null;
    this.submitting = false;
  }

  isSubmitting() {
    return this.submitting;
  }

  async checkout(event) {
    event?.preventDefault();
    if (this.submitting) return;
    const cart = this.getCart().map((item) => ({ ...item }));
    const language = this.getLanguage();
    const vi = language === 'vi';
    if (cart.length === 0) {
      this.setStatus('error', vi ? 'Giỏ hàng trống.' : 'Your cart is empty.');
      return;
    }

    const form = document.getElementById('cartCheckoutForm');
    if (!form?.reportValidity()) return;
    const fields = new FormData(form);
    const payload = {
      customer: {
        name: String(fields.get('customerName') || '').trim(),
        phone: String(fields.get('phone') || '').trim(),
        address: String(fields.get('address') || '').trim(),
        note: ''
      },
      items: cart.map((item) => ({ productId: item.id, quantity: item.quantity })),
      paymentMethod: String(fields.get('paymentMethod') || 'COD'),
      consent: fields.get('privacyConsent') === 'on'
    };
    const fingerprint = JSON.stringify(payload);
    if (this.payloadFingerprint !== fingerprint) {
      this.retryContext = null;
      this.payloadFingerprint = fingerprint;
    }

    this.submitting = true;
    const button = document.getElementById('checkoutButton');
    if (button) button.disabled = true;
    this.setStatus('info', vi ? 'Đang lưu yêu cầu đặt hàng…' : 'Saving your order request…');

    try {
      this.retryContext ||= createOrderRetryContext();
      const result = await storefrontApi.createOrder(payload, this.retryContext);
      this.retryContext = null;
      this.payloadFingerprint = null;
      this.setStatus('success', vi
        ? `Đã lưu yêu cầu ${result.order.code}. Shop cần phản hồi để xác nhận đơn.`
        : `Request ${result.order.code} was saved. The shop must reply to confirm it.`);

      const link = document.createElement('a');
      link.href = result.trackingUrl;
      link.className = 'block mt-2 font-semibold underline';
      link.textContent = vi ? 'Theo dõi yêu cầu này' : 'Track this request';
      document.getElementById('cartCheckoutStatus')?.append(link);
      this.removeOrderedItems(payload.items);
      form.reset();
    } catch (error) {
      if (error.status === 404 || error.code === 'SERVICE_NOT_CONFIGURED' || error.code === 'API_ROUTE_NOT_FOUND') {
        this.retryContext = null;
        this.payloadFingerprint = null;
        await this.sendManualZaloFallback(payload, cart);
      } else {
        this.setStatus('error', vi
          ? `Chưa xác nhận được yêu cầu. Có thể gửi lại an toàn: ${error.message}`
          : `The request could not be confirmed. You can safely retry: ${error.message}`);
      }
    } finally {
      this.submitting = false;
      this.onFinish();
    }
  }

  setStatus(type, message) {
    const status = document.getElementById('cartCheckoutStatus');
    if (!status) return;
    status.replaceChildren();
    status.setAttribute('role', type === 'error' ? 'alert' : 'status');
    status.setAttribute('aria-live', type === 'error' ? 'assertive' : 'polite');
    status.className = `text-sm ${type === 'error' ? 'text-red-700' : type === 'success' ? 'text-green-700' : 'text-gray-700'}`;
    status.textContent = message;
    status.hidden = false;
  }

  async sendManualZaloFallback(payload, cart) {
    const vi = this.getLanguage() === 'vi';
    const products = new Map(cart.map((item) => [item.id, item]));
    const lines = payload.items.map((entry) => {
      const item = products.get(entry.productId);
      const name = vi ? (item?.nameVi || item?.name) : (item?.nameEn || item?.name);
      return `• ${name} × ${entry.quantity} — ${this.formatPrice((item?.price || 0) * entry.quantity)}`;
    });
    const subtotal = payload.items.reduce((sum, entry) => {
      const item = products.get(entry.productId);
      return sum + (item?.price || 0) * entry.quantity;
    }, 0);
    const paymentMethod = getPaymentMethodLabel(payload.paymentMethod, vi ? 'vi' : 'en');
    const message = `${vi ? 'YÊU CẦU ĐẶT HÀNG' : 'ORDER REQUEST'}\n\n${lines.join('\n')}\n\n${vi ? 'Tạm tính sản phẩm' : 'Product subtotal'}: ${this.formatPrice(subtotal)}\n${vi ? 'Phí giao và tổng cuối do shop xác nhận qua Zalo.' : 'The shop will confirm delivery fee and final amount on Zalo.'}\n${vi ? 'Hình thức thanh toán mong muốn' : 'Preferred payment method'}: ${paymentMethod}\n${vi ? 'Shop sẽ gửi hướng dẫn thanh toán sau khi xác nhận đơn.' : 'The shop will share payment instructions after confirming your order.'}\n\n${vi ? 'Họ tên' : 'Name'}: ${payload.customer.name}\n${vi ? 'SĐT' : 'Phone'}: ${payload.customer.phone}\n${vi ? 'Địa chỉ' : 'Address'}: ${payload.customer.address}`;
    this.setStatus('error', vi
      ? 'Website chưa lưu được yêu cầu. Thông tin chỉ được gửi khi bạn dán và gửi tin nhắn qua Zalo.'
      : 'The website did not save the request. Details are sent only when you paste and send the message on Zalo.');

    const link = document.createElement('a');
    link.href = `https://zalo.me/${this.config.contact.zaloNumber}`;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.className = 'block mt-2 font-semibold underline';
    link.textContent = vi ? 'Mở Zalo' : 'Open Zalo';
    document.getElementById('cartCheckoutStatus')?.append(link);

    if (await copyTextToClipboard(message)) {
      const copied = document.createElement('p');
      copied.className = 'mt-1 text-sm';
      copied.textContent = vi
        ? 'Nội dung đã được sao chép; dán vào Zalo để gửi cho shop.'
        : 'Details copied; paste them into Zalo to message the shop.';
      document.getElementById('cartCheckoutStatus')?.append(copied);
      return;
    }

    showOrderHandoffFallback({
      message,
      zaloUrl: link.href,
      language: vi ? 'vi' : 'en',
      title: vi ? 'Sao chép nội dung giỏ hàng' : 'Copy cart details',
      helpText: vi
        ? 'Không thể sao chép tự động. Hãy chọn và sao chép nội dung bên dưới rồi gửi cho shop qua Zalo. Đơn chưa được xác nhận cho đến khi shop phản hồi.'
        : 'Automatic copying was blocked. Select and copy the text below, then send it to the shop on Zalo. The order is not confirmed until the shop replies.'
    });
  }
}
