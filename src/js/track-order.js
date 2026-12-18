import { storefrontApi } from './services/StorefrontApi.js';
import { formatDisplayMoney } from './services/CurrencyService.js';
import CurrencyManager from './managers/CurrencyManager.js';
import { getPaymentMethodLabel } from './services/PaymentMethods.js';

const orderStatusLabels = {
  pending_confirmation: ['Chờ shop xác nhận', 'Waiting for shop confirmation'],
  confirmed: ['Đã xác nhận', 'Confirmed'],
  processing: ['Shop đang chuẩn bị', 'Being prepared'],
  out_for_delivery: ['Đang giao', 'Out for delivery'],
  delivered: ['Đã giao', 'Delivered'],
  cancelled: ['Đã hủy', 'Cancelled']
};
const paymentStatusLabels = {
  unpaid: ['Chưa thanh toán', 'Unpaid'], pending: ['Chờ thanh toán', 'Payment pending'],
  paid: ['Đã thanh toán', 'Paid'], failed: ['Thanh toán thất bại', 'Failed'], refunded: ['Đã hoàn tiền', 'Refunded']
};
const messages = {
  loading: ['Đang tải trạng thái mới nhất…', 'Loading the latest status…'],
  loaded: ['Thông tin đơn được cập nhật từ hệ thống của shop.', 'Order details are up to date from the shop.'],
  invalid: ['Liên kết tra cứu không hợp lệ hoặc thiếu thông tin. Hãy mở lại liên kết riêng được gửi sau khi đặt hàng.', 'This tracking link is invalid or incomplete. Reopen the private link sent after you submitted the request.'],
  notFound: ['Không tìm thấy yêu cầu. Kiểm tra lại liên kết riêng hoặc liên hệ shop.', 'Request not found. Check your private link or contact the shop.'],
  unavailable: ['Chưa tải được trạng thái. Vui lòng thử lại hoặc liên hệ shop.', 'Could not load the status. Please try again or contact the shop.']
};

const statusNode = document.getElementById('trackingStatus');
const details = document.getElementById('orderDetails');
const refreshButton = document.getElementById('refreshOrder');
const languageButton = document.getElementById('languageToggle');
const trackingData = new URLSearchParams(location.hash.slice(1));
const code = trackingData.get('code') || '';
const token = trackingData.get('token') || '';
let currentLanguage = 'vi';
let currentMessage = 'loading';
let currentOrder = null;

new CurrencyManager().init();

try {
  const preference = JSON.parse(localStorage.getItem('appState') || '{}').currentLanguage;
  if (preference === 'en' || preference === 'vi') currentLanguage = preference;
} catch { /* Use Vietnamese if browser preferences cannot be read. */ }

function textFor(pair) {
  return pair[currentLanguage === 'vi' ? 0 : 1];
}

function node(tag, className, text) {
  const result = document.createElement(tag);
  if (className) result.className = className;
  if (text !== undefined) result.textContent = text;
  return result;
}

function formatDate(value) {
  const locale = currentLanguage === 'vi' ? 'vi-VN' : 'en-GB';
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
}

function setMessage(key, error = false) {
  currentMessage = key;
  statusNode.textContent = textFor(messages[key]);
  statusNode.className = error ? 'status error' : 'status';
  statusNode.hidden = false;
}

function renderOrder(order) {
  details.replaceChildren();
  const header = node('div', 'order-meta');
  const codeBlock = node('div');
  codeBlock.append(node('strong', '', order.code));
  codeBlock.append(node('p', 'muted', `${currentLanguage === 'vi' ? 'Tạo lúc' : 'Created'} ${formatDate(order.createdAt)}`));
  header.append(codeBlock, node('span', 'badge', textFor(orderStatusLabels[order.status] || [order.status, order.status])));
  details.append(header);

  details.append(node('h2', '', currentLanguage === 'vi' ? 'Sản phẩm' : 'Products'));
  const itemList = node('ul');
  for (const item of order.items || []) {
    const name = currentLanguage === 'vi' ? item.nameVi : item.nameEn;
    itemList.append(node('li', '', `${name} × ${item.quantity} ${item.unit} · ${formatDisplayMoney(item.lineTotalVnd, currentLanguage)}`));
  }
  details.append(itemList);

  const subtotal = node('div', 'total-row');
  subtotal.append(node('span', '', currentLanguage === 'vi' ? 'Tạm tính sản phẩm' : 'Product subtotal'), node('strong', '', formatDisplayMoney(order.subtotalVnd, currentLanguage)));
  const fee = node('div', 'total-row');
  fee.append(node('span', '', currentLanguage === 'vi' ? 'Phí giao' : 'Delivery fee'), node('strong', '', order.deliveryFeeVnd === null || order.status === 'pending_confirmation'
    ? (currentLanguage === 'vi' ? 'Shop sẽ xác nhận qua Zalo' : 'To be confirmed by the shop on Zalo')
    : formatDisplayMoney(order.deliveryFeeVnd, currentLanguage)));
  const total = node('div', 'total-row total');
  total.append(node('span', '', currentLanguage === 'vi' ? 'Tổng tiền' : 'Total'), node('strong', '', order.totalVnd === null
    ? (currentLanguage === 'vi' ? 'Chờ shop xác nhận' : 'Waiting for shop confirmation')
    : formatDisplayMoney(order.totalVnd, currentLanguage)));
  details.append(subtotal, fee, total);

  const method = getPaymentMethodLabel(order.paymentMethod, currentLanguage);
  const paymentState = textFor(paymentStatusLabels[order.paymentStatus] || [order.paymentStatus, order.paymentStatus]);
  details.append(node('p', 'muted', `${currentLanguage === 'vi' ? 'Thanh toán' : 'Payment'}: ${method} · ${paymentState}`));
  if (order.trackingNumber) details.append(node('p', '', `${currentLanguage === 'vi' ? 'Mã vận đơn' : 'Carrier tracking number'}: ${order.trackingNumber}`));
  details.append(node('p', 'muted', `${currentLanguage === 'vi' ? 'Cập nhật gần nhất' : 'Last updated'}: ${formatDate(order.updatedAt)}`));

  details.append(node('h2', '', currentLanguage === 'vi' ? 'Lịch sử trạng thái' : 'Status history'));
  const timeline = node('ol', 'timeline');
  for (const event of order.events || []) {
    const item = node('li');
    item.append(node('strong', '', currentLanguage === 'vi' ? event.messageVi : event.messageEn));
    item.append(node('time', '', formatDate(event.at)));
    timeline.append(item);
  }
  details.append(timeline);
  details.hidden = false;
  refreshButton.hidden = false;
  setMessage('loaded');
}

function applyLanguage() {
  document.documentElement.lang = currentLanguage;
  document.querySelectorAll('[data-en][data-vi]').forEach((element) => {
    element.textContent = element.getAttribute(`data-${currentLanguage}`);
  });
  languageButton.textContent = currentLanguage === 'vi' ? 'EN' : 'VI';
  languageButton.setAttribute('aria-label', currentLanguage === 'vi' ? 'Switch to English' : 'Chuyển sang tiếng Việt');
  if (currentOrder) renderOrder(currentOrder);
  else setMessage(currentMessage, currentMessage === 'invalid' || currentMessage === 'notFound' || currentMessage === 'unavailable');
  document.dispatchEvent(new CustomEvent('languageChanged', { detail: { language: currentLanguage } }));
}

async function loadOrder() {
  if (!/^DL\d{6}-\d{6}$/.test(code) || !/^[A-Za-z0-9_-]{32,96}$/.test(token)) {
    setMessage('invalid', true);
    return;
  }
  refreshButton.disabled = true;
  setMessage('loading');
  try {
    const response = await storefrontApi.getOrder(code, token);
    currentOrder = response.order;
    renderOrder(currentOrder);
  } catch (error) {
    currentOrder = null;
    setMessage(error.status === 404 ? 'notFound' : 'unavailable', true);
  } finally {
    refreshButton.disabled = false;
  }
}

languageButton.addEventListener('click', () => {
  currentLanguage = currentLanguage === 'vi' ? 'en' : 'vi';
  try {
    const preferences = JSON.parse(localStorage.getItem('appState') || '{}');
    localStorage.setItem('appState', JSON.stringify({ ...preferences, currentLanguage }));
  } catch { /* The page still works if browser storage is unavailable. */ }
  applyLanguage();
});
refreshButton.addEventListener('click', loadOrder);
document.addEventListener('currencyChanged', () => { if (currentOrder) renderOrder(currentOrder); });
document.addEventListener('exchangeRatesUpdated', () => { if (currentOrder) renderOrder(currentOrder); });
applyLanguage();
loadOrder();
