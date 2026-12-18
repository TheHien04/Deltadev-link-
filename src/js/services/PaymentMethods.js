/**
 * Localized labels for accepted storefront payment preferences.
 * @module services/PaymentMethods
 */

const PAYMENT_METHOD_LABELS = Object.freeze({
  COD: Object.freeze({ vi: 'Thanh toán khi nhận hàng (COD)', en: 'Cash on delivery (COD)' }),
  bank_transfer: Object.freeze({ vi: 'Chuyển khoản', en: 'Bank transfer' }),
  momo: Object.freeze({ vi: 'MoMo', en: 'MoMo' }),
  zalopay: Object.freeze({ vi: 'ZaloPay', en: 'ZaloPay' }),
  vnpay: Object.freeze({ vi: 'VNPay', en: 'VNPay' })
});

/**
 * Return the label shown for a payment preference.
 * @param {string} method
 * @param {'vi'|'en'} [language='vi']
 * @returns {string}
 */
export function getPaymentMethodLabel(method, language = 'vi') {
  const labels = Object.hasOwn(PAYMENT_METHOD_LABELS, method)
    ? PAYMENT_METHOD_LABELS[method]
    : null;
  return labels?.[language] || String(method || '');
}
