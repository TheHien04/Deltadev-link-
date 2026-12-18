/**
 * Validates the storefront order form and manages accessible field errors.
 * @module components/OrderFormValidator
 */

import APP_CONFIG from '../config/app.config.js';
import appState from '../state/AppState.js';
import { isValidAddress, isValidName, isValidVnPhone } from '../utils/validation.js';

export default class OrderFormValidator {
  constructor(config = APP_CONFIG, state = appState) {
    this.config = config;
    this.state = state;
  }

  bindInputNormalization(phoneInput, quantityInput) {
    phoneInput?.addEventListener('input', (event) => {
      event.target.value = event.target.value.replace(/[^\d+]/g, '');
    });

    quantityInput?.addEventListener('input', (event) => {
      const value = Number.parseInt(event.target.value, 10);
      const min = Number.parseInt(event.target.min, 10);
      const max = Number.parseInt(event.target.max, 10);
      if (Number.isFinite(value) && Number.isFinite(min) && value < min) event.target.value = min;
      if (Number.isFinite(value) && Number.isFinite(max) && value > max) event.target.value = max;
    });
  }

  validateField(field) {
    if (!field) return true;

    const value = field.value.trim();
    const fieldName = field.name;
    const language = this.state.get('currentLanguage');
    let errorMessage = '';

    if (field.hasAttribute('required') && !value) {
      const labels = language === 'vi'
        ? { name: 'Họ tên', phone: 'Số điện thoại', address: 'Địa chỉ' }
        : { name: 'Name', phone: 'Phone number', address: 'Address' };
      errorMessage = language === 'vi'
        ? `Vui lòng nhập ${labels[fieldName] || fieldName}.`
        : `${labels[fieldName] || fieldName} is required.`;
    } else if (fieldName === 'phone' && value && !isValidVnPhone(value)) {
      errorMessage = language === 'vi'
        ? 'Vui lòng nhập số điện thoại di động Việt Nam hợp lệ.'
        : this.config.form.validation.phone.message;
    } else if (fieldName === 'name' && value && !isValidName(value, this.config.form.validation.name.minLength)) {
      errorMessage = language === 'vi'
        ? 'Họ tên cần có ít nhất 2 ký tự.'
        : this.config.form.validation.name.message;
    } else if (fieldName === 'address' && value && !isValidAddress(value)) {
      errorMessage = language === 'vi'
        ? 'Vui lòng nhập địa chỉ giao hàng đầy đủ hơn.'
        : 'Please enter a more complete delivery address.';
    }

    if (errorMessage) this.showFieldError(field, errorMessage);
    else this.clearFieldError(field);
    return !errorMessage;
  }

  validateForm({ nameInput, phoneInput, addressInput, productSelect, privacyConsent }) {
    let isValid = true;
    [nameInput, phoneInput, addressInput].forEach((field) => {
      if (field && !this.validateField(field)) isValid = false;
    });
    const language = this.state.get('currentLanguage');

    if (!productSelect?.value) {
      this.showFieldError(productSelect, language === 'vi'
        ? 'Vui lòng chọn sản phẩm.'
        : 'Please select a product.');
      isValid = false;
    }

    if (privacyConsent && !privacyConsent.checked) {
      this.showFieldError(privacyConsent, language === 'vi'
        ? 'Vui lòng đồng ý để shop lưu thông tin nhằm xử lý yêu cầu.'
        : 'Please agree to the storage needed to process this request.');
      isValid = false;
    }

    return isValid;
  }

  showFieldError(field, message) {
    if (!field) return;
    field.classList.add('error');
    field.setAttribute('aria-invalid', 'true');
    field.style.borderColor = 'var(--color-danger)';

    const container = field.parentElement;
    if (!container) return;
    let errorElement = container.querySelector('.form-error');
    if (!errorElement) {
      errorElement = document.createElement('p');
      errorElement.className = 'form-error';
      errorElement.id = `${field.id || field.name || 'field'}-error`;
      errorElement.setAttribute('role', 'alert');
      container.appendChild(errorElement);
    }
    field.setAttribute('aria-describedby', errorElement.id);
    errorElement.textContent = message;
    errorElement.classList.add('visible');
  }

  clearFieldError(field) {
    if (!field) return;
    field.classList.remove('error');
    field.style.borderColor = '';
    field.removeAttribute('aria-invalid');
    field.removeAttribute('aria-describedby');
    field.parentElement?.querySelector('.form-error')?.classList.remove('visible');
  }

  clearErrors(form) {
    form?.querySelectorAll('.error, [aria-invalid="true"]').forEach((field) => this.clearFieldError(field));
    form?.querySelectorAll('.form-error').forEach((error) => error.remove());
  }
}
