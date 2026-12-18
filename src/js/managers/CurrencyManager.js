import {
  formatDisplayMoney,
  getDisplayCurrency,
  getRateSnapshot,
  hasDisplayRates,
  loadDisplayRates,
  setDisplayCurrency
} from '../services/CurrencyService.js';

class CurrencyManager {
  constructor() {
    this.controls = [];
  }

  init() {
    this.controls = Array.from(document.querySelectorAll('[data-currency-switcher]'));
    this.controls.forEach((control) => {
      control.addEventListener('change', () => {
        if (!setDisplayCurrency(control.value)) control.value = getDisplayCurrency();
      });
    });

    document.addEventListener('currencyChanged', () => this.refresh());
    document.addEventListener('exchangeRatesUpdated', () => this.refresh());
    document.addEventListener('exchangeRatesUnavailable', () => this.refresh());
    document.addEventListener('languageChanged', () => this.refresh());

    if (!hasDisplayRates() && getDisplayCurrency() !== 'VND') setDisplayCurrency('VND');
    this.refresh();
    void loadDisplayRates();
  }

  refresh() {
    this.syncControls();
    document.querySelectorAll('[data-price-vnd]').forEach((element) => {
      const amount = Number(element.dataset.priceVnd);
      if (Number.isFinite(amount)) element.textContent = formatDisplayMoney(amount);
    });

    this.refreshProductOptions();
    this.refreshRateNote();
  }

  syncControls() {
    const currency = getDisplayCurrency();
    const ratesReady = hasDisplayRates();
    const language = document.documentElement.lang === 'en' ? 'en' : 'vi';
    this.controls.forEach((control) => {
      control.value = currency;
      control.setAttribute('aria-label', language === 'vi' ? 'Chọn loại tiền hiển thị' : 'Select display currency');
      Array.from(control.options).forEach((option) => {
        option.disabled = option.value !== 'VND' && !ratesReady;
      });
    });
  }

  refreshProductOptions() {
    const language = document.documentElement.lang === 'en' ? 'en' : 'vi';
    document.querySelectorAll('#product option[data-product-name-vi]').forEach((option) => {
      const name = language === 'en' ? option.dataset.productNameEn : option.dataset.productNameVi;
      const unit = language === 'en' ? option.dataset.unitEn : option.dataset.unitVi;
      const amount = Number(option.dataset.price);
      if (name && Number.isFinite(amount)) {
        option.textContent = `${name} — ${formatDisplayMoney(amount)}${unit}`;
      }
    });
  }

  refreshRateNote() {
    const message = document.getElementById('currencyRateMessage');
    if (!message) return;

    const language = document.documentElement.lang === 'en' ? 'en' : 'vi';
    const snapshot = getRateSnapshot();
    if (!snapshot?.updatedUtc) {
      message.textContent = language === 'vi'
        ? 'Chưa tải được tỷ giá tham khảo; đang hiển thị giá bằng VND. Đơn hàng và thanh toán luôn tính bằng VND.'
        : 'Reference rates are unavailable; prices are shown in VND. Orders and payments are always settled in VND.';
      return;
    }

    const updatedAt = new Date(snapshot.updatedUtc);
    const formattedDate = Number.isNaN(updatedAt.valueOf())
      ? snapshot.updatedUtc
      : new Intl.DateTimeFormat(language === 'vi' ? 'vi-VN' : 'en-US', {
          year: 'numeric', month: 'short', day: 'numeric'
        }).format(updatedAt);
    message.textContent = language === 'vi'
      ? `Tỷ giá USD/EUR tham khảo, cập nhật ${formattedDate}; đơn hàng và thanh toán luôn tính bằng VND.`
      : `Indicative USD/EUR rates, updated ${formattedDate}; orders and payments are always settled in VND.`;
  }
}

export default CurrencyManager;
