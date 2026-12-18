/**
 * Form Handler
 * Handles form validation, calculation, and Zalo integration
 * @module managers/FormHandler
 */

import APP_CONFIG from '../config/app.config.js';
import appState from '../state/AppState.js';
import { normalizePhone } from '../utils/validation.js';
import { formatDisplayPrice } from '../utils/format.js';
import { storefrontApi, createOrderRetryContext } from '../services/StorefrontApi.js';
import logger from '../utils/logger.js';
import { getPaymentMethodLabel } from '../services/PaymentMethods.js';
import { copyTextToClipboard, showOrderHandoffFallback } from '../components/OrderHandoffDialog.js';
import OrderFormValidator from '../components/OrderFormValidator.js';

class FormHandler {
    constructor() {
        this.validator = new OrderFormValidator(APP_CONFIG, appState);
        this.form = null;
        this.productSelect = null;
        this.quantityInput = null;
        this.totalPriceDisplay = null;
        this.submitButton = null;
        this.paymentSelect = null;
        this.privacyConsent = null;
        this.orderRetryContext = null;
        this.orderPayloadFingerprint = null;
        this.statusElement = null;
    }

    /**
     * Initialize form handler
     */
    init() {
        logger.info('[FormHandler]', 'Initializing...');
        
        this.cacheElements();
        this.setupEventListeners();
        document.addEventListener('currencyChanged', () => this.calculateTotal());
        document.addEventListener('exchangeRatesUpdated', () => this.calculateTotal());
        this.validator.bindInputNormalization(this.phoneInput, this.quantityInput);
        
        logger.info('[FormHandler]', 'Initialized');
    }

    /**
     * Cache form elements
     */
    cacheElements() {
        this.form = document.getElementById('orderForm');
        this.productSelect = document.getElementById('product');
        this.quantityInput = document.getElementById('quantity');
        this.totalPriceDisplay = document.getElementById('totalPrice');
        this.submitButton = this.form?.querySelector('button[type="submit"]');
        
        this.nameInput = document.getElementById('name');
        this.phoneInput = document.getElementById('phone');
        this.addressInput = document.getElementById('address');
        this.messageInput = document.getElementById('message');
        this.paymentSelect = document.getElementById('paymentMethod');
        this.privacyConsent = document.getElementById('orderPrivacyConsent');
    }

    /**
     * Setup event listeners
     */
    setupEventListeners() {
        if (!this.form) {
            logger.warn('[FormHandler]', 'Order form not found');
            return;
        }

        // Form submission
        this.form.addEventListener('submit', (e) => {
            e.preventDefault();
            this.handleSubmit();
        });

        // Calculate total on product/quantity change
        if (this.productSelect) {
            this.productSelect.addEventListener('change', () => {
                this.calculateTotal();
            });
        }

        if (this.quantityInput) {
            this.quantityInput.addEventListener('input', () => {
                this.calculateTotal();
            });
        }

        // Real-time validation
        [this.nameInput, this.phoneInput, this.addressInput].forEach(input => {
            if (input) {
                input.addEventListener('blur', () => {
                    this.validator.validateField(input);
                });

                input.addEventListener('input', () => {
                    // Clear error on input
                    this.validator.clearFieldError(input);
                });
            }
        });
    }

    /**
     * Validate a single field
     * @param {HTMLElement} field - Input field to validate
     * @returns {boolean} Is valid
     */
    /**
     * Calculate order total
     */
    calculateTotal() {
        if (!this.productSelect || !this.quantityInput || !this.totalPriceDisplay) {
            return;
        }

        const selectedOption = this.productSelect.options[this.productSelect.selectedIndex];
        if (!this.productSelect.value || !selectedOption?.hasAttribute('data-price')) {
            this.totalPriceDisplay.textContent = '—';
            appState.set('orderTotal', 0);
            return;
        }

        const price = parseInt(selectedOption.getAttribute('data-price')) || 0;
        const quantity = parseInt(this.quantityInput.value) || 0;
        
        const total = price * quantity;
        
        // Update display with formatted price
        this.totalPriceDisplay.textContent = formatDisplayPrice(total);
        
        // Update state
        appState.set('orderTotal', total);
    }

    /**
     * Format price with thousand separators
     * @param {number} price - Price to format
     * @returns {string} Formatted price
     */
    formatPrice(price) {
        return formatDisplayPrice(price);
    }

    /**
     * Handle form submission
     */
    async handleSubmit() {
        // Validate form
        if (!this.validator.validateForm({
            nameInput: this.nameInput,
            phoneInput: this.phoneInput,
            addressInput: this.addressInput,
            productSelect: this.productSelect,
            privacyConsent: this.privacyConsent
        })) {
            logger.warn('[FormHandler]', 'Form validation failed');
            
            // Scroll to first error
            const firstError = this.form.querySelector('.error');
            if (firstError) {
                firstError.focus();
                const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
                firstError.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'center' });
            }
            
            return;
        }

        const formData = this.getFormData();
        const payload = {
            customer: { name: formData.name, phone: formData.phone, address: formData.address, note: formData.message },
            items: [{ productId: formData.productId, quantity: formData.quantity }],
            paymentMethod: formData.paymentMethod,
            consent: this.privacyConsent?.checked === true
        };
        const fingerprint = JSON.stringify(payload);
        if (this.orderPayloadFingerprint !== fingerprint) {
            this.orderRetryContext = null;
            this.orderPayloadFingerprint = fingerprint;
        }
        this.submitButton.disabled = true;
        this.setSubmissionStatus('info', appState.get('currentLanguage') === 'vi' ? 'Đang gửi yêu cầu đặt hàng…' : 'Sending your order request…');

        try {
            this.orderRetryContext ||= createOrderRetryContext();
            const result = await storefrontApi.createOrder(payload, this.orderRetryContext);
            this.orderRetryContext = null;
            this.orderPayloadFingerprint = null;
            this.showOrderCreated(result);
            this.form.reset();
            if (this.quantityInput) this.quantityInput.value = '1';
            this.calculateTotal();
            logger.info('[FormHandler]', `Order request saved as ${result.order.code}`);
        } catch (error) {
            if (error.status === 404 || error.code === 'SERVICE_NOT_CONFIGURED' || error.code === 'API_ROUTE_NOT_FOUND') {
                this.orderRetryContext = null;
                this.orderPayloadFingerprint = null;
                this.showManualOrderFallback(formData);
            } else {
                const language = appState.get('currentLanguage');
                this.setSubmissionStatus('error', language === 'vi'
                    ? `Chưa xác nhận được yêu cầu. Bạn có thể gửi lại an toàn: ${error.message}`
                    : `The request could not be confirmed. You can safely retry: ${error.message}`);
            }
            logger.warn('[FormHandler]', 'Order request was not confirmed by the server', error);
        } finally {
            this.submitButton.disabled = false;
        }
    }

    /**
     * Get form data
     * @returns {object} Form data
     */
    getFormData() {
        const selectedOption = this.productSelect.options[this.productSelect.selectedIndex];
        
        return {
            name: this.nameInput.value.trim(),
            phone: normalizePhone(this.phoneInput.value.trim()),
            address: this.addressInput.value.trim(),
            product: selectedOption.textContent,
            productId: this.productSelect.value,
            quantity: parseInt(this.quantityInput.value),
            subtotal: appState.get('orderTotal'),
            paymentMethod: this.paymentSelect?.value || 'COD',
            message: this.messageInput?.value.trim() || '',
            timestamp: new Date().toISOString()
        };
    }

    setSubmissionStatus(type, message, link = null) {
        if (!this.statusElement) {
            this.statusElement = document.createElement('div');
            this.statusElement.id = 'orderFormStatus';
            this.form.prepend(this.statusElement);
        }
        this.statusElement.setAttribute('role', type === 'error' ? 'alert' : 'status');
        this.statusElement.setAttribute('aria-live', type === 'error' ? 'assertive' : 'polite');
        this.statusElement.className = `order-form-status ${type}`;
        this.statusElement.replaceChildren();
        const text = document.createElement('p');
        text.textContent = message;
        this.statusElement.appendChild(text);
        if (link) this.statusElement.appendChild(link);
        this.statusElement.hidden = false;
    }

    showOrderCreated(result) {
        const language = appState.get('currentLanguage');
        const message = language === 'vi'
            ? `Đã lưu yêu cầu ${result.order.code}. Đơn chỉ được xác nhận sau khi shop phản hồi.`
            : `Request ${result.order.code} was saved. The shop must reply before the order is confirmed.`;
        const link = document.createElement('a');
        link.href = result.trackingUrl;
        link.className = 'mt-2 inline-block font-semibold underline';
        link.textContent = language === 'vi' ? 'Theo dõi yêu cầu này' : 'Track this request';
        this.setSubmissionStatus('success', message, link);
    }

    async showManualOrderFallback(formData) {
        const language = appState.get('currentLanguage');
        const message = this.generateZaloMessage(formData);
        const statusText = language === 'vi'
            ? 'Website chưa lưu được yêu cầu. Gửi nội dung này qua Zalo; shop cần phản hồi để xác nhận đơn.'
            : 'The website did not save this request. Send these details on Zalo; the shop must reply to confirm the order.';
        const link = document.createElement('a');
        link.href = `https://zalo.me/${APP_CONFIG.contact.zaloNumber}`;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.className = 'mt-2 inline-block font-semibold underline';
        link.textContent = language === 'vi' ? 'Mở Zalo' : 'Open Zalo';
        this.setSubmissionStatus('error', statusText, link);
        if (await copyTextToClipboard(message)) {
            const copied = document.createElement('p');
            copied.className = 'mt-1 text-sm';
            copied.textContent = language === 'vi' ? 'Nội dung đã được sao chép; dán vào cuộc trò chuyện.' : 'Details copied; paste them into the conversation.';
            this.statusElement.appendChild(copied);
        } else {
            showOrderHandoffFallback({
                message,
                zaloUrl: link.href,
                language,
                title: language === 'vi' ? 'Sao chép nội dung đơn hàng' : 'Copy your order details',
                helpText: language === 'vi'
                    ? 'Trình duyệt không cho phép sao chép tự động. Chọn và sao chép nội dung bên dưới, rồi gửi cho shop trên Zalo. Đơn chưa được xác nhận cho đến khi shop phản hồi.'
                    : 'Automatic copy was blocked. Select and copy the details below, then send them to the shop on Zalo. The order is not confirmed until the shop replies.'
            });
        }
    }

    /**
     * Generate Zalo message from form data
     * @param {object} data - Form data
     * @returns {string} Message text
     */
    generateZaloMessage(data) {
        const lang = appState.get('currentLanguage');
        const paymentMethod = getPaymentMethodLabel(data.paymentMethod, lang);
        
        if (lang === 'vi') {
            return `🍖 ĐƠN HÀNG MỚI - DELTADEV LINK

👤 Họ tên: ${data.name}
📞 SĐT: ${data.phone}
📍 Địa chỉ: ${data.address}

🛒 SẢN PHẨM
- ${data.product}
- Số lượng: ${data.quantity}

💰 TẠM TÍNH SẢN PHẨM: ${this.formatPrice(data.subtotal)}
🚚 Phí giao và số tiền cuối cùng sẽ được shop xác nhận qua Zalo.
💳 Hình thức thanh toán mong muốn: ${paymentMethod}
Shop sẽ gửi hướng dẫn thanh toán sau khi xác nhận đơn.

${data.message ? `📝 Ghi chú: ${data.message}` : ''}

---
Cảm ơn bạn đã đặt hàng! 🙏`;
        } else {
            return `🍖 NEW ORDER - DELTADEV LINK

👤 Name: ${data.name}
📞 Phone: ${data.phone}
📍 Address: ${data.address}

🛒 ORDER DETAILS
- ${data.product}
- Quantity: ${data.quantity}

💰 PRODUCT SUBTOTAL: ${this.formatPrice(data.subtotal)}
🚚 Delivery fee and final amount will be confirmed by the shop on Zalo.
💳 Preferred payment method: ${paymentMethod}
The shop will share payment instructions after confirming your order.

${data.message ? `📝 Notes: ${data.message}` : ''}

---
Thank you for your order! 🙏`;
        }
    }

    /**
     * Reset form
     */
    resetForm() {
        if (this.form) {
            this.form.reset();
            this.calculateTotal();
            
            this.validator.clearErrors(this.form);
        }
    }
}

export default FormHandler;
